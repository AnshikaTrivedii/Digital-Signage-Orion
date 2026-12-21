import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InvitationStatus, MembershipStatus, OrganizationRole, OrganizationStatus, PlatformRole, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { getJwtSecret } from '../common/config/jwt-secret';
import { RequestActor } from '../common/interfaces/request-with-actor.interface';
import { PrismaService } from '../prisma/prisma.service';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { BootstrapSuperAdminDto } from './dto/bootstrap-super-admin.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly auditService: AuditService,
  ) {}

  async bootstrapSuperAdmin(dto: BootstrapSuperAdminDto) {
    const existing = await this.prisma.user.count({
      where: { platformRole: PlatformRole.SUPER_ADMIN },
    });

    if (existing > 0) {
      throw new ForbiddenException('Super admin bootstrap already completed');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase(),
        fullName: dto.fullName,
        passwordHash,
        platformRole: PlatformRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
      },
    });

    await this.auditService.log({
      actorUserId: user.id,
      action: 'bootstrap.super_admin.created',
      targetType: 'user',
      targetId: user.id,
      summary: `Bootstrapped first super admin ${user.email}`,
    });

    return this.createSessionResponse(user.id);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
      include: {
        memberships: {
          where: { status: MembershipStatus.ACTIVE },
          include: {
            organization: true,
            permissions: {
              select: { featureKey: true, accessLevel: true },
              orderBy: { featureKey: 'asc' },
            },
          },
        },
      },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.createSessionResponse(user.id);
  }

  async platformLogin(dto: LoginDto) {
    const result = await this.login(dto);
    if (!result.user.platformRole) throw new UnauthorizedException('Invalid credentials');
    return this.createSessionResponse(result.user.id!, true);
  }

  async acceptInvitation(dto: AcceptInvitationDto) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { token: dto.token },
      include: { organization: true },
    });

    if (!invitation || invitation.status !== InvitationStatus.PENDING) {
      throw new NotFoundException('Invitation not found or no longer valid');
    }

    if (invitation.expiresAt.getTime() < Date.now()) {
      await this.prisma.invitation.update({
        where: { id: invitation.id },
        data: { status: InvitationStatus.EXPIRED },
      });
      throw new BadRequestException('Invitation expired');
    }

    if (invitation.organization.status !== OrganizationStatus.ACTIVE && invitation.role !== OrganizationRole.ORG_ADMIN) {
      throw new ForbiddenException('Organization must be active before onboarding members');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const email = invitation.email.toLowerCase();
    const existingUser = await this.prisma.user.findUnique({ where: { email } });

    const user =
      existingUser ??
      (await this.prisma.user.create({
        data: {
          email,
          fullName: dto.fullName,
          passwordHash,
          status: UserStatus.ACTIVE,
        },
      }));

    if (existingUser) {
      if (existingUser.status !== UserStatus.ACTIVE || !(await bcrypt.compare(dto.password, existingUser.passwordHash))) {
        throw new UnauthorizedException('Use the existing account password to accept this invitation');
      }
      if (existingUser.platformRole) throw new ForbiddenException('Staff accounts cannot accept customer invitations');
    }

    const membership = await this.prisma.organizationMembership.upsert({
      where: {
        userId_organizationId: {
          userId: user.id,
          organizationId: invitation.organizationId,
        },
      },
      update: {
        role: invitation.role,
        status: MembershipStatus.ACTIVE,
      },
      create: {
        userId: user.id,
        organizationId: invitation.organizationId,
        role: invitation.role,
        status: MembershipStatus.ACTIVE,
      },
    });

    await this.prisma.invitation.update({
      where: { id: invitation.id },
      data: {
        status: InvitationStatus.ACCEPTED,
        acceptedAt: new Date(),
        acceptedByUserId: user.id,
      },
    });

    await this.auditService.log({
      actorUserId: user.id,
      organizationId: invitation.organizationId,
      action: 'invitation.accepted',
      targetType: 'membership',
      targetId: membership.id,
      summary: `${email} accepted ${invitation.role} invitation for ${invitation.organization.name}`,
    });

    return this.createSessionResponse(user.id);
  }

  async me(actor: RequestActor) {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      include: {
        memberships: {
          include: {
            organization: true,
            permissions: {
              select: { featureKey: true, accessLevel: true },
              orderBy: { featureKey: 'asc' },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const memberships = user.memberships
      .filter((membership) => membership.status === MembershipStatus.ACTIVE)
      .map((membership) => ({
        id: membership.id,
        role: membership.role,
        status: membership.status,
        organization: {
          id: membership.organization.id,
          name: membership.organization.name,
          slug: membership.organization.slug,
          status: membership.organization.status,
        },
        permissions: membership.permissions,
      }))
      .sort((left, right) => left.organization.name.localeCompare(right.organization.name));

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      platformRole: user.platformRole,
      memberships,
      activeOrganization: actor.organization ?? null,
    };
  }

  async resolveActorFromToken(token: string, scope: { organizationId?: string; organizationSlug?: string }) {
    let payload: { sub: string; aud?: string };

    try {
      payload = await this.jwtService.verifyAsync<{ sub: string; aud?: string }>(token, {
        secret: getJwtSecret(),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'TokenExpiredError') {
        throw new UnauthorizedException(
          'CMS session expired (JWT). Sign in again. Device pairing tokens are separate and were not revoked.',
        );
      }
      throw new UnauthorizedException('Invalid token');
    }

    if (payload.aud && payload.aud !== 'orion-platform') throw new UnauthorizedException('Invalid token audience');
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        memberships: {
          where: { status: MembershipStatus.ACTIVE },
          include: {
            organization: true,
            permissions: {
              select: { featureKey: true, accessLevel: true },
              orderBy: { featureKey: 'asc' },
            },
          },
        },
      },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('User not available');
    }

    const actor: RequestActor = {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      platformRole: user.platformRole,
    };

    if (payload.aud === 'orion-platform') {
      if (!user.platformRole) throw new UnauthorizedException('Staff access removed');
      actor.authScope = 'platform';
      return actor;
    }

    const canImpersonateOrganization =
      user.platformRole === PlatformRole.SUPER_ADMIN ||
      user.platformRole === PlatformRole.PLATFORM_ADMIN;

    const orgMembership = user.memberships.find((membership) => {
      if (scope.organizationId) {
        return membership.organizationId === scope.organizationId;
      }
      if (scope.organizationSlug) {
        return membership.organization.slug === scope.organizationSlug;
      }
      return false;
    });

    if (orgMembership) {
      actor.organization = {
        id: orgMembership.organization.id,
        slug: orgMembership.organization.slug,
        role: orgMembership.role,
        status: orgMembership.organization.status,
      };
      return actor;
    }

    // Platform operators may act on any tenant via the org header, even when they
    // also have a personal membership elsewhere.
    if (canImpersonateOrganization && (scope.organizationId || scope.organizationSlug)) {
      const organization = await this.prisma.organization.findFirst({
        where: scope.organizationId
          ? { id: scope.organizationId }
          : scope.organizationSlug
            ? { slug: scope.organizationSlug }
            : undefined,
      });

      if (!organization) {
        throw new NotFoundException('Organization not found for requested context');
      }

      actor.organization = {
        id: organization.id,
        slug: organization.slug,
        role: OrganizationRole.ORG_ADMIN,
        status: organization.status,
      };
      return actor;
    }

    // Heal stale/missing client org scope for normal members so API calls do not
    // fail with "Missing active organization context".
    const fallbackMembership = user.memberships[0];
    if (fallbackMembership) {
      if (scope.organizationId || scope.organizationSlug) {
        this.logger.warn(
          `Organization scope missed for userId=${user.id} requestedId=${scope.organizationId ?? 'n/a'} ` +
            `requestedSlug=${scope.organizationSlug ?? 'n/a'}; falling back to membership org=${fallbackMembership.organizationId}`,
        );
      }
      actor.organization = {
        id: fallbackMembership.organization.id,
        slug: fallbackMembership.organization.slug,
        role: fallbackMembership.role,
        status: fallbackMembership.organization.status,
      };
    }

    return actor;
  }

  async issueInvitationToken() {
    return randomBytes(24).toString('hex');
  }

  private async createSessionResponse(userId: string, platform = false) {
    const accessToken = await this.jwtService.signAsync(
      { sub: userId, ...(platform ? { aud: 'orion-platform' } : {}) },
      {
        secret: getJwtSecret(),
        expiresIn: '12h',
      },
    );
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: {
          include: {
            organization: true,
            permissions: {
              select: { featureKey: true, accessLevel: true },
              orderBy: { featureKey: 'asc' },
            },
          },
        },
      },
    });

    return {
      accessToken,
      expiresAt,
      user: {
        id: user?.id,
        email: user?.email,
        fullName: user?.fullName,
        platformRole: user?.platformRole ?? null,
        memberships:
          user?.memberships.map((membership) => ({
            organizationId: membership.organizationId,
            organizationName: membership.organization.name,
            organizationSlug: membership.organization.slug,
            role: membership.role,
            status: membership.status,
            permissions: membership.permissions,
          })) ?? [],
      },
    };
  }
}
