import {
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { createHmac, timingSafeEqual } from "crypto";
import { InvoiceState, PaymentState, SubscriptionState } from "@prisma/client";
export type VerifiedEvent = {
  eventRef: string;
  accountRef: string;
  subscriptionRef: string;
};
export type ProviderSnapshot = {
  subscriptionRef: string;
  customerRef: string;
  status: SubscriptionState;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  invoices: Array<{
    id: string;
    status: InvoiceState;
    currency: string;
    amountDueMinor: number;
    amountPaidMinor: number;
    payments: Array<{ id: string; status: PaymentState; amountMinor: number }>;
  }>;
};
export interface BillingProvider {
  verify(raw: Buffer, signature: string | undefined): VerifiedEvent;
  fetchSubscription(
    accountRef: string,
    subscriptionRef: string,
  ): Promise<ProviderSnapshot>;
  createCheckout(): Promise<never>;
}
export function testBillingEnabled() {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.ORION_ENV !== "production" &&
    process.env.ORION_BILLING_TEST_ENABLED === "true"
  );
}
export function assertTestBillingEnabled() {
  if (!testBillingEnabled())
    throw new ServiceUnavailableException("No payment provider is configured");
  if (
    !process.env.ORION_BILLING_TEST_SECRET ||
    process.env.ORION_BILLING_TEST_SECRET.length < 32
  )
    throw new ServiceUnavailableException(
      "Test provider secret must contain at least 32 characters",
    );
}
function ref(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(value);
}
function money(value: unknown) {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 2147483647
  );
}
export function validateSnapshot(
  snapshot: ProviderSnapshot,
  subscriptionRef: string,
): ProviderSnapshot {
  if (
    !snapshot ||
    snapshot.subscriptionRef !== subscriptionRef ||
    !ref(snapshot.customerRef) ||
    !Object.values(SubscriptionState).includes(snapshot.status) ||
    typeof snapshot.cancelAtPeriodEnd !== "boolean" ||
    !Array.isArray(snapshot.invoices) ||
    snapshot.invoices.length > 100
  )
    throw new BadRequestException("Invalid provider subscription snapshot");
  for (const date of [snapshot.currentPeriodStart, snapshot.currentPeriodEnd])
    if (
      date !== null &&
      (typeof date !== "string" || !Number.isFinite(Date.parse(date)))
    )
      throw new BadRequestException("Invalid billing period");
  if (
    snapshot.currentPeriodStart &&
    snapshot.currentPeriodEnd &&
    Date.parse(snapshot.currentPeriodEnd) <=
      Date.parse(snapshot.currentPeriodStart)
  )
    throw new BadRequestException("Invalid billing period ordering");
  const invoices = new Set<string>();
  const payments = new Set<string>();
  for (const invoice of snapshot.invoices) {
    if (
      !ref(invoice.id) ||
      invoices.has(invoice.id) ||
      !Object.values(InvoiceState).includes(invoice.status) ||
      !/^[A-Z]{3}$/.test(invoice.currency) ||
      !money(invoice.amountDueMinor) ||
      !money(invoice.amountPaidMinor) ||
      !Array.isArray(invoice.payments) ||
      invoice.payments.length > 100
    )
      throw new BadRequestException("Invalid provider invoice");
    invoices.add(invoice.id);
    for (const payment of invoice.payments) {
      if (
        !ref(payment.id) ||
        payments.has(payment.id) ||
        !Object.values(PaymentState).includes(payment.status) ||
        !money(payment.amountMinor)
      )
        throw new BadRequestException("Invalid provider payment");
      payments.add(payment.id);
    }
  }
  return snapshot;
}
/** Development-only adapter. Snapshots are trusted operator fixtures, never webhook data. */
export class TestBillingProvider implements BillingProvider {
  verify(raw: Buffer, signature: string | undefined): VerifiedEvent {
    assertTestBillingEnabled();
    if (raw.length > 64 * 1024)
      throw new BadRequestException("Webhook exceeds 64 KiB");
    const match = /^t=(\d+),v1=([a-f0-9]{64})$/.exec(signature || "");
    if (!match || Math.abs(Date.now() / 1000 - Number(match[1])) > 300)
      throw new UnauthorizedException("Invalid webhook signature");
    const expected = createHmac(
      "sha256",
      process.env.ORION_BILLING_TEST_SECRET!,
    )
      .update(`${match[1]}.`)
      .update(raw)
      .digest();
    if (!timingSafeEqual(expected, Buffer.from(match[2], "hex")))
      throw new UnauthorizedException("Invalid webhook signature");
    let event: VerifiedEvent;
    try {
      event = JSON.parse(raw.toString("utf8"));
    } catch {
      throw new BadRequestException("Invalid webhook JSON");
    }
    if (
      !event ||
      !ref(event.eventRef) ||
      !ref(event.accountRef) ||
      !ref(event.subscriptionRef)
    )
      throw new BadRequestException("Invalid webhook event");
    return {
      eventRef: event.eventRef,
      accountRef: event.accountRef,
      subscriptionRef: event.subscriptionRef,
    };
  }
  async fetchSubscription(
    accountRef: string,
    subscriptionRef: string,
  ): Promise<ProviderSnapshot> {
    assertTestBillingEnabled();
    let fixtures: Record<string, ProviderSnapshot>;
    try {
      fixtures = JSON.parse(process.env.ORION_BILLING_TEST_SNAPSHOTS || "{}");
    } catch {
      throw new ServiceUnavailableException("Invalid test provider fixtures");
    }
    const snapshot = fixtures[`${accountRef}:${subscriptionRef}`];
    if (!snapshot)
      throw new ServiceUnavailableException("Provider snapshot unavailable");
    return validateSnapshot(snapshot, subscriptionRef);
  }
  async createCheckout(): Promise<never> {
    throw new ServiceUnavailableException(
      "Checkout is disabled until a live provider is selected",
    );
  }
}
