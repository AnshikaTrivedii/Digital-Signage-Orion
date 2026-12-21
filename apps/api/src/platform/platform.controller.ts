import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { AuthService } from "../auth/auth.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { PlatformRolesGuard } from "../auth/platform-roles.guard";
import { PlatformSession } from "../auth/platform-session.decorator";
import { LoginDto } from "../auth/dto/login.dto";
import { CurrentActor } from "../common/decorators/current-actor.decorator";
import { PlatformRoles } from "../common/decorators/platform-roles.decorator";
import type { RequestActor } from "../common/interfaces/request-with-actor.interface";
import { OrganizationsService } from "../organizations/organizations.service";
import { UsersService } from "../users/users.service";
import { CreateOrganizationDto } from "../organizations/dto/create-organization.dto";
import { UpdateOrganizationDto } from "../organizations/dto/update-organization.dto";
import { ActivateOrganizationDto } from "../organizations/dto/activate-organization.dto";
import { InviteFirstAdminDto } from "../organizations/dto/invite-first-admin.dto";
import { CreateMemberDto } from "../organizations/dto/create-member.dto";
import { InviteMemberDto } from "../organizations/dto/invite-member.dto";
import { UpdateMemberPermissionsDto } from "../organizations/dto/update-member-permissions.dto";
import { UpdateMemberRoleDto } from "../organizations/dto/update-member-role.dto";
import { CreatePlatformUserDto } from "../users/dto/create-platform-user.dto";

@Controller("platform/auth")
@PlatformSession()
export class PlatformAuthController {
  constructor(private readonly auth: AuthService) {}
  @Post("login") login(@Body() dto: LoginDto) {
    return this.auth.platformLogin(dto);
  }
  @Get("me")
  @UseGuards(JwtAuthGuard, PlatformRolesGuard)
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN", "SALES", "SUPPORT")
  async me(@CurrentActor() actor: RequestActor) {
    return {
      id: actor.userId,
      email: actor.email,
      fullName: actor.fullName,
      platformRole: actor.platformRole,
    };
  }
}
@Controller("platform/organizations")
@PlatformSession()
@UseGuards(JwtAuthGuard, PlatformRolesGuard)
@PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN", "SALES", "SUPPORT")
export class PlatformOrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}
  @Get() async list(@CurrentActor() actor: RequestActor) {
    const rows = await this.organizations.listOrganizations(actor);
    return rows.map(({ memberships, ...row }) => ({
      ...row,
      _count: { ...row._count, memberships: memberships.length },
    }));
  }
  @Get(":id") async get(
    @CurrentActor() actor: RequestActor,
    @Param("id") id: string,
  ) {
    const rows = await this.organizations.listOrganizations(actor);
    const row = rows.find((row) => row.id === id);
    if (!row) throw new NotFoundException("Organization not found");
    const { memberships, ...summary } = row;
    return {
      ...summary,
      _count: { ...summary._count, memberships: memberships.length },
    };
  }
  @Post()
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN", "SALES")
  create(
    @CurrentActor() actor: RequestActor,
    @Body() dto: CreateOrganizationDto,
  ) {
    return this.organizations.createOrganization(actor, dto);
  }
  @Patch(":id")
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN")
  update(
    @CurrentActor() actor: RequestActor,
    @Param("id") id: string,
    @Body() dto: UpdateOrganizationDto,
  ) {
    return this.organizations.updateOrganization(actor, id, dto);
  }
  @Patch(":id/activate")
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN")
  activate(
    @CurrentActor() actor: RequestActor,
    @Param("id") id: string,
    @Body() dto: ActivateOrganizationDto,
  ) {
    return this.organizations.activateOrganization(actor, id, dto);
  }
  @Post(":id/first-admin-invitations")
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN", "SALES")
  inviteAdmin(
    @CurrentActor() actor: RequestActor,
    @Param("id") id: string,
    @Body() dto: InviteFirstAdminDto,
  ) {
    return this.organizations.inviteFirstAdmin(actor, id, dto);
  }
  @Get(":id/members")
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN", "SUPPORT")
  members(@CurrentActor() actor: RequestActor, @Param("id") id: string) {
    return this.organizations.listMembers(actor, id);
  }
  @Post(":id/members")
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN")
  createMember(
    @CurrentActor() actor: RequestActor,
    @Param("id") id: string,
    @Body() dto: CreateMemberDto,
  ) {
    return this.organizations.createMember(actor, id, dto);
  }
  @Post(":id/members/invitations")
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN")
  inviteMember(
    @CurrentActor() actor: RequestActor,
    @Param("id") id: string,
    @Body() dto: InviteMemberDto,
  ) {
    return this.organizations.inviteMember(actor, id, dto);
  }
  @Patch(":id/members/:memberId/permissions")
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN")
  permissions(
    @CurrentActor() actor: RequestActor,
    @Param("id") id: string,
    @Param("memberId") memberId: string,
    @Body() dto: UpdateMemberPermissionsDto,
  ) {
    return this.organizations.updateMemberPermissions(actor, id, memberId, dto);
  }
  @Patch(":id/members/:memberId/role")
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN")
  role(
    @CurrentActor() actor: RequestActor,
    @Param("id") id: string,
    @Param("memberId") memberId: string,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    return this.organizations.updateMemberRole(actor, id, memberId, dto);
  }
  @Delete(":id/members/:memberId")
  @PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN")
  remove(
    @CurrentActor() actor: RequestActor,
    @Param("id") id: string,
    @Param("memberId") memberId: string,
  ) {
    return this.organizations.removeMember(actor, id, memberId);
  }
}
@Controller("platform/users")
@PlatformSession()
@UseGuards(JwtAuthGuard, PlatformRolesGuard)
@PlatformRoles("SUPER_ADMIN", "PLATFORM_ADMIN")
export class PlatformUsersController {
  constructor(private readonly users: UsersService) {}
  @Get() list() {
    return this.users.listPlatformUsers();
  }
  @Post()
  @PlatformRoles("SUPER_ADMIN")
  create(
    @CurrentActor() actor: RequestActor,
    @Body() dto: CreatePlatformUserDto,
  ) {
    if (dto.platformRole === "SUPER_ADMIN")
      throw new ForbiddenException(
        "Super admin provisioning requires a separate operational procedure",
      );
    return this.users.createPlatformUser(actor, dto);
  }
}
