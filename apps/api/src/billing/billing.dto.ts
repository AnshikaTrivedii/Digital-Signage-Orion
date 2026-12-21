import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  IsIn,
} from "class-validator";
import {
  BillingInterval,
  BillingMode,
  SubscriptionState,
} from "@prisma/client";
export class CreatePlanDto {
  @Matches(/^[a-z0-9-]{1,60}$/) code!: string;
  @IsInt() @Min(1) @Max(2147483647) version!: number;
  @IsString() @MaxLength(160) name!: string;
  @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsInt() @Min(0) @Max(2147483647) amountMinor!: number;
  @IsEnum(BillingInterval) interval!: BillingInterval;
  @IsOptional() @IsInt() @Min(1) @Max(2147483647) deviceLimit?: number | null;
  @IsOptional() @IsObject() features?: Record<string, boolean>;
}
export class CreateSubscriptionDto {
  @IsString() @MaxLength(100) organizationId!: string;
  @IsString() @MaxLength(100) planId!: string;
  @IsIn([SubscriptionState.ACTIVE, SubscriptionState.TRIALING])
  status!: SubscriptionState;
  @IsOptional()
  @IsIn([BillingMode.MANUAL, BillingMode.TEST])
  mode?: BillingMode;
  @IsOptional() @IsString() @MaxLength(100) providerAccountRef?: string;
  @IsOptional() @IsString() @MaxLength(160) providerCustomerRef?: string;
  @IsOptional() @IsString() @MaxLength(160) providerSubscriptionRef?: string;
  @IsString() @MaxLength(500) reason!: string;
}
export class UpdateSubscriptionDto {
  @IsOptional() @IsEnum(SubscriptionState) status?: SubscriptionState;
  @IsOptional() @IsBoolean() cancelAtPeriodEnd?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(2147483647) deviceLimit?: number | null;
  @IsString() @MaxLength(500) reason!: string;
}
