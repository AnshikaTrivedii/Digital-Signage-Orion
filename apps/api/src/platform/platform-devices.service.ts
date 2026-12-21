import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  DeviceManagementService,
  OFFLINE_THRESHOLD_MS,
} from "../device-management/device-management.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  PlatformDevicesQuery,
  DeviceMonitorStatus,
} from "./platform-devices.dto";

@Injectable()
export class PlatformDevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly management: DeviceManagementService,
  ) {}
  async list(query: PlatformDevicesQuery) {
    const now = new Date();
    const cutoff = new Date(now.getTime() - OFFLINE_THRESHOLD_MS);
    const paired: Prisma.DeviceWhereInput = {
      isPaired: true,
      organizationId: { not: null },
    };
    const statuses: Record<DeviceMonitorStatus, Prisma.DeviceWhereInput> = {
      all: {},
      online: { ...paired, status: "ONLINE", lastSeenAt: { gte: cutoff } },
      warning: { ...paired, status: "WARNING", lastSeenAt: { gte: cutoff } },
      offline: {
        ...paired,
        OR: [
          { status: "OFFLINE" },
          { lastSeenAt: null },
          { lastSeenAt: { lt: cutoff } },
        ],
      },
      unpaired: { OR: [{ isPaired: false }, { organizationId: null }] },
    };
    const filters: Prisma.DeviceWhereInput[] = [statuses[query.status]];
    if (query.organizationId)
      filters.push({
        organizationId:
          query.organizationId === "unassigned" ? null : query.organizationId,
      });
    const search = query.q?.trim();
    if (search) {
      const text = { contains: search, mode: "insensitive" as const };
      filters.push({
        OR: [
          { name: text },
          { location: text },
          { ip: text },
          { playerVersion: text },
          { organization: { name: text } },
          { organization: { slug: text } },
        ],
      });
    }
    const where: Prisma.DeviceWhereInput = { AND: filters };
    const [
      rows,
      total,
      fleetTotal,
      online,
      offline,
      warning,
      unpaired,
      organizations,
    ] = await this.prisma.$transaction(
      [
        this.prisma.device.findMany({
          where,
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          orderBy: [{ name: "asc" }, { id: "asc" }],
          // Never return deviceToken, pairingSecret, pairingCode, signed screenshots or private telemetry blobs.
          select: {
            id: true,
            name: true,
            status: true,
            organizationId: true,
            isPaired: true,
            location: true,
            ip: true,
            lastSeenAt: true,
            playerVersion: true,
            androidVersion: true,
            deviceModel: true,
            cpu: true,
            ram: true,
            temp: true,
            networkStatus: true,
            playbackStatus: true,
            currentAsset: true,
            currentContent: true,
            currentPlaylist: { select: { name: true } },
            currentLayout: { select: { name: true } },
            organization: { select: { id: true, name: true, slug: true } },
          },
        }),
        this.prisma.device.count({ where }),
        this.prisma.device.count(),
        this.prisma.device.count({ where: statuses.online }),
        this.prisma.device.count({ where: statuses.offline }),
        this.prisma.device.count({ where: statuses.warning }),
        this.prisma.device.count({ where: statuses.unpaired }),
        this.prisma.organization.findMany({
          select: { id: true, name: true, slug: true },
          orderBy: { name: "asc" },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      items: rows.map(
        ({
          status,
          organizationId,
          currentAsset,
          currentContent,
          currentPlaylist,
          currentLayout,
          ...row
        }) => ({
          ...row,
          status:
            !row.isPaired || !organizationId
              ? "unpaired"
              : this.management
                  .resolveEffectiveStatus(
                    { status, lastSeenAt: row.lastSeenAt },
                    now.getTime(),
                  )
                  .toLowerCase(),
          currentContent: currentAsset || currentContent || null,
          assignment: currentPlaylist?.name || currentLayout?.name || null,
        }),
      ),
      total,
      page: query.page,
      pageSize: query.pageSize,
      organizations,
      summary: { total: fleetTotal, online, offline, warning, unpaired },
      updatedAt: now.toISOString(),
    };
  }
}
