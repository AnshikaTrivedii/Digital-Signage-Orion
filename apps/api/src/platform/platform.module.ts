import { Module } from "@nestjs/common";
import { DeviceManagementModule } from "../device-management/device-management.module";
import { PlatformDevicesController } from "./platform-devices.controller";
import { PlatformDevicesService } from "./platform-devices.service";
import { AuthModule } from "../auth/auth.module";
import { OrganizationsModule } from "../organizations/organizations.module";
import { UsersModule } from "../users/users.module";
import {
  PlatformAuthController,
  PlatformOrganizationsController,
  PlatformUsersController,
} from "./platform.controller";
@Module({
  imports: [
    AuthModule,
    OrganizationsModule,
    UsersModule,
    DeviceManagementModule,
  ],
  providers: [PlatformDevicesService],
  controllers: [
    PlatformDevicesController,
    PlatformAuthController,
    PlatformOrganizationsController,
    PlatformUsersController,
  ],
})
export class PlatformModule {}
