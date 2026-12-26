import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
  RawBodyRequest,
  BadRequestException,
  HttpCode,
} from "@nestjs/common";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { PlatformRolesGuard } from "../auth/platform-roles.guard";
import { PlatformSession } from "../auth/platform-session.decorator";
import { PlatformRoles } from "../common/decorators/platform-roles.decorator";
import { CurrentActor } from "../common/decorators/current-actor.decorator";
import type { RequestActor } from "../common/interfaces/request-with-actor.interface";
import { BillingService } from "./billing.service";
import {
  CreatePlanDto,
  CreateSubscriptionDto,
  UpdateSubscriptionDto,
} from "./billing.dto";
@Controller("platform/billing")
@PlatformSession()
@UseGuards(JwtAuthGuard, PlatformRolesGuard)
@PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN", "SALES", "SUPPORT")
export class BillingController {
  constructor(private readonly billing: BillingService) {}
  @Get("plans") plans() {
    return this.billing.plans();
  }
  @Post("plans") @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN") createPlan(
    @CurrentActor() actor: RequestActor,
    @Body() dto: CreatePlanDto,
  ) {
    return this.billing.createPlan(actor, dto);
  }
  @Get("subscriptions") subscriptions() {
    return this.billing.subscriptions();
  }
  @Post("subscriptions")
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN")
  createSubscription(
    @CurrentActor() actor: RequestActor,
    @Body() dto: CreateSubscriptionDto,
  ) {
    return this.billing.createSubscription(actor, dto);
  }
  @Patch("subscriptions/:id")
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN")
  update(
    @CurrentActor() actor: RequestActor,
    @Param("id") id: string,
    @Body() dto: UpdateSubscriptionDto,
  ) {
    return this.billing.updateSubscription(actor, id, dto);
  }
  @Post("subscriptions/:id/reconcile")
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN")
  reconcile(@CurrentActor() actor: RequestActor, @Param("id") id: string) {
    return this.billing.reconcile(actor, id);
  }
  @Get("invoices") invoices() {
    return this.billing.invoices();
  }
  @Get("payments") payments() {
    return this.billing.payments();
  }
  @Get("events") events() {
    return this.billing.events();
  }
  @Get("audit") audit() {
    return this.billing.audit();
  }
}
// Separate from the session-guarded staff controller: providers authenticate by signature.
@Controller("platform/billing/webhooks")
export class BillingWebhookController {
  constructor(private readonly billing: BillingService) {}
  @Post(":provider")
  @HttpCode(200)
  webhook(
    @Param("provider") provider: string,
    @Req() request: RawBodyRequest<Request>,
  ) {
    if (!request.rawBody)
      throw new BadRequestException("Raw webhook body is required");
    return this.billing.webhook(
      provider,
      request.rawBody,
      request.get("x-orion-test-signature"),
    );
  }
}
