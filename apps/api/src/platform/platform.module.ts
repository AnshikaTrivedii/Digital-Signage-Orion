import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { OrganizationsModule } from "../organizations/organizations.module";
import { UsersModule } from "../users/users.module";
import {
  PlatformAuthController,
  PlatformOrganizationsController,
  PlatformUsersController,
} from "./platform.controller";
@Module({
  imports: [AuthModule, OrganizationsModule, UsersModule],
  controllers: [
    PlatformAuthController,
    PlatformOrganizationsController,
    PlatformUsersController,
  ],
})
export class PlatformModule {}
