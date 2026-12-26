import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { PlatformRolesGuard } from "../auth/platform-roles.guard";
import { PlatformSession } from "../auth/platform-session.decorator";
import { PlatformRoles } from "../common/decorators/platform-roles.decorator";
import { PlatformDevicesQuery } from "./platform-devices.dto";
import { PlatformDevicesService } from "./platform-devices.service";
@Controller("platform/devices")
@PlatformSession()
@UseGuards(JwtAuthGuard, PlatformRolesGuard)
@PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN", "SALES", "SUPPORT")
export class PlatformDevicesController {
  constructor(private readonly devices: PlatformDevicesService) {}
  @Get() list(@Query() query: PlatformDevicesQuery) {
    return this.devices.list(query);
  }
}
