import { MetricsService } from "../observability/metrics.service";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { BillingMode, Prisma, SubscriptionState } from "@prisma/client";
import { createHash } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { lockOrganization } from "../common/organization-lock";
import type { RequestActor } from "../common/interfaces/request-with-actor.interface";
import {
  CreatePlanDto,
  CreateSubscriptionDto,
  UpdateSubscriptionDto,
} from "./billing.dto";
import {
  assertTestBillingEnabled,
  ProviderSnapshot,
  TestBillingProvider,
  VerifiedEvent,
} from "./provider";
import { assertManualTransition } from "./transitions";

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsService,
  ) {}
  private readonly provider = new TestBillingProvider();
  plans() {
    return this.prisma.billingPlan.findMany({
      orderBy: [{ code: "asc" }, { version: "desc" }],
    });
  }
  subscriptions() {
    return this.prisma.organizationSubscription.findMany({
      include: {
        plan: true,
        organization: { select: { id: true, name: true, deviceLimit: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }
  invoices() {
    return this.prisma.billingInvoice.findMany({
      include: { organization: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  }
  payments() {
    return this.prisma.billingPayment.findMany({
      include: { organization: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  }
  events() {
    return this.prisma.billingWebhookEvent.findMany({
      orderBy: { receivedAt: "desc" },
      take: 200,
    });
  }
  audit() {
    return this.prisma.auditLog.findMany({
      where: { action: { startsWith: "billing." } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  }
  private reason(reason: string) {
    if (!reason?.trim())
      throw new BadRequestException("An audit reason is required");
    return reason.trim();
  }
  async createPlan(actor: RequestActor, dto: CreatePlanDto) {
    const name = dto.name.trim();
    if (
      !(Intl as typeof Intl & { supportedValuesOf(key: "currency"): string[] })
        .supportedValuesOf("currency")
        .includes(dto.currency)
    )
      throw new BadRequestException("Unknown ISO currency");
    if (!name) throw new BadRequestException("Plan name is required");
    if (
      dto.features &&
      (Object.keys(dto.features).length > 100 ||
        Object.entries(dto.features).some(
          ([key, value]) =>
            !/^[a-zA-Z0-9_-]{1,60}$/.test(key) || typeof value !== "boolean",
        ))
    )
      throw new BadRequestException(
        "Features must be named boolean entitlements",
      );
    return this.prisma.$transaction(async (tx) => {
      const plan = await tx.billingPlan.create({
        data: {
          ...dto,
          name,
          features: dto.features || {},
          deviceLimit: dto.deviceLimit ?? null,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          action: "billing.plan.created",
          targetType: "billing_plan",
          targetId: plan.id,
          summary: `Created ${plan.code} version ${plan.version}`,
          metadata: { currency: plan.currency, amountMinor: plan.amountMinor },
        },
      });
      return plan;
    });
  }
  private async allowance(
    tx: Prisma.TransactionClient,
    organizationId: string,
    next: number | null,
  ) {
    const used = await tx.device.count({ where: { organizationId } });
    if (next !== null && next < used)
      throw new BadRequestException(
        `Device limit cannot be lower than the ${used} registered devices`,
      );
    await tx.organization.update({
      where: { id: organizationId },
      data: { deviceLimit: next },
    });
  }
  async createSubscription(actor: RequestActor, dto: CreateSubscriptionDto) {
    const reason = this.reason(dto.reason);
    const mode = dto.mode || BillingMode.MANUAL;
    if (mode === BillingMode.TEST) {
      assertTestBillingEnabled();
      if (
        ![
          dto.providerAccountRef,
          dto.providerCustomerRef,
          dto.providerSubscriptionRef,
        ].every((value) => value && /^[A-Za-z0-9_-]{1,160}$/.test(value))
      )
        throw new BadRequestException("Test provider references are required");
    }
    return this.prisma.$transaction(async (tx) => {
      await lockOrganization(tx, dto.organizationId);
      if (
        await tx.organizationSubscription.findFirst({
          where: { organizationId: dto.organizationId, current: true },
        })
      )
        throw new ConflictException(
          "Organization already has a current subscription",
        );
      const plan = await tx.billingPlan.findUnique({
        where: { id: dto.planId },
      });
      if (!plan) throw new NotFoundException("Plan not found");
      await this.allowance(tx, dto.organizationId, plan.deviceLimit);
      const subscription = await tx.organizationSubscription.create({
        data: {
          organizationId: dto.organizationId,
          planId: plan.id,
          status: dto.status,
          mode,
          provider: mode === BillingMode.MANUAL ? "manual" : "test",
          providerAccountRef:
            mode === BillingMode.TEST ? dto.providerAccountRef! : "default",
          providerCustomerRef:
            mode === BillingMode.TEST ? dto.providerCustomerRef : null,
          providerSubscriptionRef:
            mode === BillingMode.TEST ? dto.providerSubscriptionRef : null,
          deviceLimit: plan.deviceLimit,
          features: plan.features as Prisma.InputJsonValue,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          organizationId: dto.organizationId,
          action: "billing.subscription.created",
          targetType: "subscription",
          targetId: subscription.id,
          summary: reason,
          metadata: { planId: plan.id, mode, deviceLimit: plan.deviceLimit },
        },
      });
      return subscription;
    });
  }
  async updateSubscription(
    actor: RequestActor,
    id: string,
    dto: UpdateSubscriptionDto,
  ) {
    const reason = this.reason(dto.reason);
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.organizationSubscription.findUnique({
        where: { id },
      });
      if (!before) throw new NotFoundException("Subscription not found");
      await lockOrganization(tx, before.organizationId);
      // Read after the shared lock so concurrent cancellation cannot be overwritten.
      const subscription = await tx.organizationSubscription.findUniqueOrThrow({
        where: { id },
      });
      if (!subscription.current)
        throw new ConflictException(
          "Historical subscriptions cannot be edited",
        );
      if (
        subscription.mode !== BillingMode.MANUAL &&
        (dto.status !== undefined || dto.cancelAtPeriodEnd !== undefined)
      )
        throw new BadRequestException(
          "Provider subscription lifecycle is controlled by verified provider state",
        );
      const data: Prisma.OrganizationSubscriptionUpdateInput = {};
      if (dto.status !== undefined) {
        assertManualTransition(subscription.status, dto.status);
        data.status = dto.status;
        data.current = dto.status !== SubscriptionState.CANCELED;
      }
      if (dto.cancelAtPeriodEnd !== undefined)
        data.cancelAtPeriodEnd = dto.cancelAtPeriodEnd;
      if ("deviceLimit" in dto) {
        await this.allowance(
          tx,
          subscription.organizationId,
          dto.deviceLimit ?? null,
        );
        data.deviceLimit = dto.deviceLimit ?? null;
      }
      const updated = await tx.organizationSubscription.update({
        where: { id },
        data,
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          organizationId: subscription.organizationId,
          action: "billing.subscription.updated",
          targetType: "subscription",
          targetId: id,
          summary: reason,
          metadata: {
            previousStatus: subscription.status,
            status: updated.status,
            previousDeviceLimit: subscription.deviceLimit,
            deviceLimit: updated.deviceLimit,
            cancelAtPeriodEnd: updated.cancelAtPeriodEnd,
          },
        },
      });
      // Cancellation and delinquency never suspend organizations or remove existing playback.
      return updated;
    });
  }
  private async applySnapshot(
    tx: Prisma.TransactionClient,
    id: string,
    snapshot: ProviderSnapshot,
    actorUserId: string | null,
  ) {
    const before = await tx.organizationSubscription.findUniqueOrThrow({
      where: { id },
    });
    await lockOrganization(tx, before.organizationId);
    const subscription = await tx.organizationSubscription.findUniqueOrThrow({
      where: { id },
      include: { plan: true },
    });
    if (
      snapshot.customerRef !== subscription.providerCustomerRef ||
      snapshot.subscriptionRef !== subscription.providerSubscriptionRef
    )
      throw new ConflictException(
        "Provider references do not match this organization",
      );
    if (
      (!subscription.current ||
        subscription.status === SubscriptionState.CANCELED) &&
      snapshot.status !== SubscriptionState.CANCELED
    )
      throw new ConflictException("Cannot reopen a historical subscription");
    const scope = {
      provider: subscription.provider,
      providerAccountRef: subscription.providerAccountRef,
      mode: subscription.mode,
    };
    for (const invoice of snapshot.invoices) {
      if (invoice.currency !== subscription.plan.currency)
        throw new ConflictException(
          "Provider currency does not match the subscribed plan",
        );
      const key = { ...scope, providerInvoiceRef: invoice.id };
      const existing = await tx.billingInvoice.findUnique({
        where: { provider_providerAccountRef_mode_providerInvoiceRef: key },
      });
      if (existing && existing.subscriptionId !== id)
        throw new ConflictException("Invoice belongs to another subscription");
      const values = {
        status: invoice.status,
        currency: invoice.currency,
        amountDueMinor: invoice.amountDueMinor,
        amountPaidMinor: invoice.amountPaidMinor,
      };
      const saved = await tx.billingInvoice.upsert({
        where: { provider_providerAccountRef_mode_providerInvoiceRef: key },
        create: {
          ...key,
          ...values,
          organizationId: subscription.organizationId,
          subscriptionId: id,
        },
        update: values,
      });
      for (const payment of invoice.payments) {
        const paymentKey = { ...scope, providerPaymentRef: payment.id };
        const previous = await tx.billingPayment.findUnique({
          where: {
            provider_providerAccountRef_mode_providerPaymentRef: paymentKey,
          },
        });
        if (previous && previous.invoiceId !== saved.id)
          throw new ConflictException("Payment belongs to another invoice");
        await tx.billingPayment.upsert({
          where: {
            provider_providerAccountRef_mode_providerPaymentRef: paymentKey,
          },
          create: {
            ...paymentKey,
            organizationId: subscription.organizationId,
            invoiceId: saved.id,
            currency: invoice.currency,
            amountMinor: payment.amountMinor,
            status: payment.status,
          },
          update: {
            currency: invoice.currency,
            amountMinor: payment.amountMinor,
            status: payment.status,
          },
        });
      }
    }
    const updated = await tx.organizationSubscription.update({
      where: { id },
      data: {
        status: snapshot.status,
        current: snapshot.status !== SubscriptionState.CANCELED,
        currentPeriodStart: snapshot.currentPeriodStart
          ? new Date(snapshot.currentPeriodStart)
          : null,
        currentPeriodEnd: snapshot.currentPeriodEnd
          ? new Date(snapshot.currentPeriodEnd)
          : null,
        cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
        lastReconciledAt: new Date(),
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId,
        organizationId: subscription.organizationId,
        action: "billing.subscription.reconciled",
        targetType: "subscription",
        targetId: id,
        summary: "Applied authoritative provider snapshot",
        metadata: {
          previousStatus: subscription.status,
          status: snapshot.status,
          provider: subscription.provider,
          mode: subscription.mode,
        },
      },
    });
    return updated;
  }
  private async processEvent(id: string) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "BillingWebhookEvent" WHERE id = ${id} FOR UPDATE`;
          const event = await tx.billingWebhookEvent.findUniqueOrThrow({
            where: { id },
          });
          if (event.status === "PROCESSED")
            return { received: true, duplicate: true };
          const subscription = await tx.organizationSubscription.findUnique({
            where: {
              provider_providerAccountRef_mode_providerSubscriptionRef: {
                provider: event.provider,
                providerAccountRef: event.providerAccountRef,
                mode: event.mode,
                providerSubscriptionRef: event.providerSubscriptionRef,
              },
            },
          });
          if (!subscription)
            throw new NotFoundException(
              "No organization is bound to this provider subscription",
            );
          await lockOrganization(tx, subscription.organizationId);
          const snapshot = await this.provider.fetchSubscription(
            event.providerAccountRef,
            event.providerSubscriptionRef,
          );
          await this.applySnapshot(tx, subscription.id, snapshot, null);
          await tx.billingWebhookEvent.update({
            where: { id },
            data: {
              status: "PROCESSED",
              processedAt: new Date(),
              lastError: null,
              attempts: { increment: 1 },
            },
          });
          return { received: true, duplicate: false };
        },
        { timeout: 15000 },
      );
    } catch (error) {
      this.metrics.increment("BillingWebhookFailure");
      await this.prisma.billingWebhookEvent.updateMany({
        where: { id, status: { not: "PROCESSED" } },
        data: {
          status: "FAILED",
          attempts: { increment: 1 },
          lastError:
            error instanceof Error
              ? error.message.slice(0, 500)
              : "Processing failed",
        },
      });
      throw error;
    }
  }
  async webhook(provider: string, raw: Buffer, signature: string | undefined) {
    if (provider !== "test")
      throw new ServiceUnavailableException(
        "No payment provider is configured",
      );
    let event: VerifiedEvent;
    try {
      event = this.provider.verify(raw, signature);
    } catch (error) {
      this.metrics.increment("BillingWebhookInvalid");
      throw error;
    }
    const key = {
      provider: "test",
      providerAccountRef: event.accountRef,
      mode: BillingMode.TEST,
      providerEventRef: event.eventRef,
    };
    const payloadHash = createHash("sha256").update(raw).digest("hex");
    let receipt;
    try {
      receipt = await this.prisma.billingWebhookEvent.create({
        data: {
          ...key,
          providerSubscriptionRef: event.subscriptionRef,
          payloadHash,
        },
      });
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2002"
      )
        throw error;
      receipt = await this.prisma.billingWebhookEvent.findUniqueOrThrow({
        where: { provider_providerAccountRef_mode_providerEventRef: key },
      });
      if (receipt.payloadHash !== payloadHash)
        throw new ConflictException(
          "Event identifier was reused with different content",
        );
    }
    const result = await this.processEvent(receipt.id);
    if (!result.duplicate) this.metrics.increment("BillingWebhookProcessed");
    return result;
  }
  async reconcile(actor: RequestActor, id: string) {
    const subscription = await this.prisma.organizationSubscription.findUnique({
      where: { id },
    });
    if (!subscription) throw new NotFoundException("Subscription not found");
    if (
      subscription.mode !== BillingMode.TEST ||
      subscription.provider !== "test"
    )
      throw new BadRequestException(
        "This subscription has no configured payment provider",
      );
    const result = await this.prisma.$transaction(
      async (tx) => {
        await lockOrganization(tx, subscription.organizationId);
        const snapshot = await this.provider.fetchSubscription(
          subscription.providerAccountRef,
          subscription.providerSubscriptionRef!,
        );
        return this.applySnapshot(tx, id, snapshot, actor.userId);
      },
      { timeout: 15000 },
    );
    const events = await this.prisma.billingWebhookEvent.findMany({
      where: {
        provider: subscription.provider,
        providerAccountRef: subscription.providerAccountRef,
        mode: subscription.mode,
        providerSubscriptionRef: subscription.providerSubscriptionRef!,
        status: { not: "PROCESSED" },
      },
      take: 100,
    });
    for (const event of events) await this.processEvent(event.id);
    this.metrics.increment("BillingReconciliationSuccess");
    return result;
  }
}
