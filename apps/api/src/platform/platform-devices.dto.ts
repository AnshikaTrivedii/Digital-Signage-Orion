import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from "class-validator";
export const DEVICE_MONITOR_STATUSES = [
  "all",
  "online",
  "offline",
  "warning",
  "unpaired",
] as const;
export type DeviceMonitorStatus = (typeof DEVICE_MONITOR_STATUSES)[number];
export class PlatformDevicesQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsString() @MaxLength(100) organizationId?: string;
  @IsOptional() @IsIn(DEVICE_MONITOR_STATUSES) status: DeviceMonitorStatus =
    "all";
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize = 50;
}
