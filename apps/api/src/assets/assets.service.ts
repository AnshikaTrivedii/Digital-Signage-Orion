import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { AssetStatus, AssetType, type Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { RequestActor } from '../common/interfaces/request-with-actor.interface';
import { PrismaService } from '../prisma/prisma.service';
import { S3Service } from '../s3/s3.service';
import { PlaylistSyncService } from '../sync/playlist-sync.service';
import { lockOrganization } from '../common/organization-lock';
import { CreateFolderDto } from './dto/create-folder.dto';
import { CreateUrlAssetDto } from './dto/create-url-asset.dto';
import { RequestUploadDto } from './dto/request-upload.dto';
import { UpdateAssetDto } from './dto/update-asset.dto';
import { UpdateAssetTagsDto } from './dto/update-asset-tags.dto';
import { UpdateFolderDto } from './dto/update-folder.dto';
import {
  getPreviewKind,
  resolveUploadMedia,
} from './asset-media.utils';
import {
  activeUploadCutoff,
  getStorageTotals,
  MAX_ASSET_BYTES,
  storageQuotaResponse,
  UPLOAD_RESERVATION_MAX_AGE_MS,
  UPLOAD_URL_TTL_SECONDS,
} from './storage-quota';

@Injectable()
export class AssetsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AssetsService.name);
  private cleanupTimer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly s3: S3Service,
    private readonly auditService: AuditService,
    private readonly playlistSync: PlaylistSyncService,
  ) {}

  onModuleInit() {
    this.cleanupTimer = setInterval(() => {
      void this.cleanupExpiredUploads().catch(error => this.logger.error('Storage cleanup failed', error));
    }, 10 * 60 * 1000);
    this.cleanupTimer.unref();
    void this.cleanupExpiredUploads().catch(error => this.logger.error('Initial storage cleanup failed', error));
  }

  onModuleDestroy() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }

  async getStorageQuota(actor: RequestActor, organizationId: string) {
    this.ensureOrganizationAccess(actor, organizationId);
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { storageLimitBytes: true },
    });
    if (!organization) throw new NotFoundException('Organization not found');
    return storageQuotaResponse(
      organization.storageLimitBytes,
      await getStorageTotals(this.prisma, organizationId),
    );
  }

  async createUrlAsset(actor: RequestActor, organizationId: string, dto: CreateUrlAssetDto) {
    this.ensureOrganizationAccess(actor, organizationId);
    this.assertCanEdit(actor);

    const name = dto.name.trim();
    const url = dto.url.trim();
    const defaultDurationSeconds = dto.durationSeconds ?? 15;

    if (defaultDurationSeconds < 1) {
      throw new BadRequestException('Duration must be at least 1 second');
    }

    const folderId = await this.resolveFolderId(organizationId, dto.folderId);

    const asset = await this.prisma.asset.create({
      data: {
        organizationId,
        folderId,
        name,
        type: AssetType.URL,
        status: AssetStatus.READY,
        mimeType: 'text/uri-list',
        fileSize: 0,
        s3Key: null,
        url,
        defaultDurationSeconds,
        uploadedById: actor.userId,
      },
      include: {
        uploadedBy: {
          select: { id: true, fullName: true, email: true },
        },
      },
    });

    await this.auditService.log({
      actorUserId: actor.userId,
      organizationId,
      action: 'asset.url.created',
      targetType: 'asset',
      targetId: asset.id,
      summary: `${actor.email} created URL asset ${asset.name}`,
      metadata: { url, defaultDurationSeconds },
    });

    return this.enrichAssetResponse(asset);
  }

  async requestUpload(actor: RequestActor, organizationId: string, dto: RequestUploadDto) {
    this.ensureOrganizationAccess(actor, organizationId);
    this.assertCanEdit(actor);

    let resolved;
    try {
      resolved = resolveUploadMedia(dto.filename, dto.mimeType);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Unsupported file type',
      );
    }

    const folderId = await this.resolveFolderId(organizationId, dto.folderId);
    const defaultDurationSeconds =
      dto.durationSeconds ?? resolved.defaultDurationSeconds;

    const updatedAsset = await this.prisma.$transaction(async tx => {
      await lockOrganization(tx, organizationId);
      const organization = await tx.organization.findUnique({
        where: { id: organizationId }, select: { storageLimitBytes: true },
      });
      if (!organization) throw new NotFoundException('Organization not found');
      const totals = await getStorageTotals(tx, organizationId);
      if (organization.storageLimitBytes !== null &&
          totals.usedBytes + totals.reservedBytes + BigInt(dto.fileSize) > organization.storageLimitBytes) {
        throw new ConflictException('Storage limit reached. Delete media or contact Orion to raise your limit.');
      }
      const asset = await tx.asset.create({
        data: {
          organizationId, folderId, name: dto.filename,
          type: resolved.assetType, status: AssetStatus.UPLOADING,
          mimeType: resolved.mimeType, fileSize: dto.fileSize,
          defaultDurationSeconds, documentFormat: resolved.documentFormat,
          uploadedById: actor.userId,
        },
      });
      const assetKey = this.s3.buildAssetKey(organizationId, asset.id, dto.filename);
      return tx.asset.update({
        where: { id: asset.id },
        data: { s3Key: this.s3.stageAssetUploads ? `asset-uploads/${assetKey}` : assetKey },
      });
    });

    const local = this.s3.useLocalStorage;
    const createOnly = !local && !this.publishedAssetKey(updatedAsset.s3Key!);
    let uploadUrl: string;
    try {
      uploadUrl = local
        ? this.s3.buildLocalUploadUrl(organizationId, updatedAsset.id)
        : await this.s3.generateUploadUrl(updatedAsset.s3Key!, resolved.mimeType, UPLOAD_URL_TTL_SECONDS, createOnly);
    } catch (error) {
      await this.failUpload(organizationId, updatedAsset.id);
      throw error;
    }

    return {
      asset: await this.enrichAssetResponse(updatedAsset),
      uploadUrl,
      uploadMode: local ? 'local' : 's3',
      uploadHeaders: createOnly ? { 'If-None-Match': '*' } : {},
    };
  }

  async receiveUpload(
    actor: RequestActor,
    organizationId: string,
    assetId: string,
    data: Buffer,
  ) {
    this.ensureOrganizationAccess(actor, organizationId);
    this.assertCanEdit(actor);
    if (!this.s3.useLocalStorage) throw new BadRequestException('Direct API upload is disabled');

    if (data.length < 1 || data.length > MAX_ASSET_BYTES) {
      throw new BadRequestException('File size must be between 1 byte and 500 MB');
    }
    await this.prisma.$transaction(async tx => {
      await lockOrganization(tx, organizationId);
      const asset = await tx.asset.findFirst({ where: { id: assetId, organizationId } });
      if (!asset) throw new NotFoundException('Asset not found');
      if (asset.status !== AssetStatus.UPLOADING || !asset.s3Key || asset.createdAt < activeUploadCutoff()) {
        throw new BadRequestException('Asset is not awaiting upload');
      }
      try {
        await this.s3.saveLocalFile(asset.s3Key, data, true);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
          throw new ConflictException('File has already been uploaded');
        }
        throw error;
      }
    }, { timeout: 30_000 });
    return { success: true };
  }

  async abortUpload(actor: RequestActor, organizationId: string, assetId: string) {
    this.ensureOrganizationAccess(actor, organizationId);
    this.assertCanEdit(actor);
    await this.failUpload(organizationId, assetId);
    return { success: true };
  }

  async confirmUpload(actor: RequestActor, organizationId: string, assetId: string) {
    this.ensureOrganizationAccess(actor, organizationId);
    this.assertCanEdit(actor);

    const asset = await this.prisma.asset.findFirst({
      where: { id: assetId, organizationId },
    });

    if (!asset) {
      throw new NotFoundException('Asset not found');
    }

    if (asset.type === AssetType.URL) {
      throw new BadRequestException('URL assets do not require upload confirmation');
    }

    if (!asset.s3Key) {
      throw new BadRequestException('Asset is missing storage key');
    }

    if (asset.status === AssetStatus.READY) return this.enrichAssetResponse(asset);
    if (asset.status !== AssetStatus.UPLOADING) throw new BadRequestException('Upload is no longer active');

    const uploadKey = asset.s3Key;
    const publishedKey = this.publishedAssetKey(uploadKey);
    const uploaded = await this.s3.headObject(uploadKey);
    const result = await this.prisma.$transaction(async tx => {
      await lockOrganization(tx, organizationId);
      const current = await tx.asset.findFirst({ where: { id: assetId, organizationId } });
      if (!current) throw new NotFoundException('Asset not found');
      if (current.status === AssetStatus.READY) return { accepted: true as const, asset: current, alreadyConfirmed: true };
      if (current.status !== AssetStatus.UPLOADING) throw new BadRequestException('Upload is no longer active');

      const now = new Date();
      const expired = current.createdAt < activeUploadCutoff(now);
      const organization = await tx.organization.findUnique({
        where: { id: organizationId }, select: { storageLimitBytes: true },
      });
      if (!organization) throw new NotFoundException('Organization not found');
      const totals = await getStorageTotals(tx, organizationId, now);
      const otherReserved = totals.reservedBytes - (expired ? 0n : BigInt(current.fileSize));
      const checkSize = (head: typeof uploaded) => {
        if (expired) return 'Upload has expired';
        if (!head) return 'File not found in storage. Upload may have failed.';
        if (head.contentLength < 1 || head.contentLength > MAX_ASSET_BYTES) return 'Invalid uploaded file size';
        if (organization.storageLimitBytes !== null &&
            totals.usedBytes + otherReserved + BigInt(head.contentLength) > organization.storageLimitBytes) {
          return 'Storage limit reached. Delete media or contact Orion to raise your limit.';
        }
        return null;
      };
      let head = uploaded;
      let reason = checkSize(head);
      if (!reason && publishedKey) {
        // Only the API can write the final key. Check the copy, since the staged file may have changed.
        await this.s3.copyObject(uploadKey, publishedKey);
        head = await this.s3.headObject(publishedKey);
        reason = checkSize(head);
      }
      if (reason || !head) {
        await tx.asset.update({ where: { id: assetId }, data: { status: AssetStatus.ERROR } });
        return { accepted: false as const, reason: reason ?? 'Invalid uploaded file' };
      }

      const key = publishedKey ?? uploadKey;
      if (publishedKey) await this.scheduleObjectCleanup(uploadKey, current.createdAt, tx);
      const updated = await tx.asset.update({
        where: { id: assetId },
        data: {
          status: AssetStatus.READY, fileSize: head.contentLength, s3Key: key,
          contentHash: head.etag ?? null,
          contentVersion: { increment: 1 },
          thumbnailS3Key: current.type === AssetType.IMAGE ? key : current.thumbnailS3Key,
        },
      });
      return { accepted: true as const, asset: updated, alreadyConfirmed: false };
    }, { timeout: 30_000 });
    if (!result.accepted) {
      await this.deleteFailedObject(uploadKey, asset.createdAt);
      throw new ConflictException(result.reason);
    }
    const updatedAsset = result.asset;
    if (result.alreadyConfirmed) return this.enrichAssetResponse(updatedAsset);
    if (publishedKey) await this.deleteUploadedObject(uploadKey);

    await this.playlistSync.bumpPlaylistsForAsset(assetId);
    await this.playlistSync.bumpLayoutsForAsset(assetId);

    await this.auditService.log({
      actorUserId: actor.userId,
      organizationId,
      action: 'asset.uploaded',
      targetType: 'asset',
      targetId: assetId,
      summary: `${actor.email} uploaded ${asset.name}`,
      metadata: { filename: asset.name, type: asset.type, fileSize: updatedAsset.fileSize },
    });

    return this.enrichAssetResponse(updatedAsset);
  }

  async listAssets(
    actor: RequestActor,
    organizationId: string,
    filters: {
      type?: string;
      search?: string;
      page?: number;
      limit?: number;
      folderId?: string | null;
      scope?: 'folder' | 'all';
    },
  ) {
    this.ensureOrganizationAccess(actor, organizationId);

    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.min(100, Math.max(1, filters.limit ?? 50));
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {
      organizationId,
      status: AssetStatus.READY,
    };

    if (filters.type && Object.values(AssetType).includes(filters.type as AssetType)) {
      where.type = filters.type;
    }

    if (filters.search) {
      where.name = { contains: filters.search, mode: 'insensitive' };
    }

    // Folder scoping: when scope is 'all' (or a global search is in progress) we return
    // assets from every folder. Otherwise we restrict to the requested folder, where an
    // omitted/null folderId means the root (unfiled) assets.
    const scopeAll = filters.scope === 'all' || Boolean(filters.search);
    if (!scopeAll) {
      where.folderId = filters.folderId ?? null;
    }

    const [assets, total] = await Promise.all([
      this.prisma.asset.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          uploadedBy: {
            select: { id: true, fullName: true, email: true },
          },
        },
      }),
      this.prisma.asset.count({ where }),
    ]);

    const assetsWithUrls = await Promise.all(
      assets.map((asset) => this.enrichAssetResponse(asset)),
    );

    return {
      assets: assetsWithUrls,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getAsset(actor: RequestActor, organizationId: string, assetId: string) {
    this.ensureOrganizationAccess(actor, organizationId);

    const asset = await this.prisma.asset.findFirst({
      where: { id: assetId, organizationId },
      include: {
        uploadedBy: {
          select: { id: true, fullName: true, email: true },
        },
      },
    });

    if (!asset) {
      throw new NotFoundException('Asset not found');
    }

    return this.enrichAssetResponse(asset);
  }

  async deleteAsset(actor: RequestActor, organizationId: string, assetId: string) {
    this.ensureOrganizationAccess(actor, organizationId);
    this.assertCanEdit(actor);

    const asset = await this.prisma.asset.findFirst({
      where: { id: assetId, organizationId },
    });

    if (!asset) {
      throw new NotFoundException('Asset not found');
    }

    const [playlistLinks, layoutZones] = await Promise.all([
      this.prisma.playlistAsset.findMany({ where: { assetId }, select: { playlistId: true } }),
      this.prisma.layoutZone.findMany({ where: { assetId }, select: { layoutId: true } }),
    ]);

    await this.prisma.$transaction(async tx => {
      await lockOrganization(tx, organizationId);
      const current = await tx.asset.findUnique({ where: { id: assetId } });
      if (!current) throw new NotFoundException('Asset not found');
      if (current.status !== AssetStatus.READY) {
        throw new BadRequestException('Only confirmed assets can be deleted. Cancel pending uploads instead.');
      }
      // Keep the row and its quota usage if the object cannot be removed.
      if (current.s3Key) {
        await this.scheduleObjectCleanup(current.s3Key, current.createdAt, tx);
        await this.s3.deleteObject(current.s3Key);
      }
      await tx.asset.delete({ where: { id: assetId } });
    }, { timeout: 30_000 });

    for (const playlistId of new Set(playlistLinks.map((link) => link.playlistId))) {
      await this.playlistSync.bumpPlaylist(playlistId, 'asset-deleted');
    }
    for (const layoutId of new Set(layoutZones.map((zone) => zone.layoutId))) {
      await this.playlistSync.bumpLayout(layoutId, 'asset-deleted');
    }

    await this.auditService.log({
      actorUserId: actor.userId,
      organizationId,
      action: 'asset.deleted',
      targetType: 'asset',
      targetId: assetId,
      summary: `${actor.email} deleted asset ${asset.name}`,
      metadata: { filename: asset.name, type: asset.type },
    });

    return { success: true };
  }

  async updateTags(actor: RequestActor, organizationId: string, assetId: string, dto: UpdateAssetTagsDto) {
    this.ensureOrganizationAccess(actor, organizationId);
    this.assertCanEdit(actor);

    const asset = await this.prisma.asset.findFirst({
      where: { id: assetId, organizationId },
    });

    if (!asset) {
      throw new NotFoundException('Asset not found');
    }

    const updated = await this.prisma.asset.update({
      where: { id: assetId },
      data: { tags: dto.tags },
    });

    return this.enrichAssetResponse(updated);
  }

  async updateAsset(actor: RequestActor, organizationId: string, assetId: string, dto: UpdateAssetDto) {
    this.ensureOrganizationAccess(actor, organizationId);
    this.assertCanEdit(actor);

    const asset = await this.prisma.asset.findFirst({
      where: { id: assetId, organizationId },
    });

    if (!asset) {
      throw new NotFoundException('Asset not found');
    }

    const data: Record<string, unknown> = {};
    if (typeof dto.name === 'string') {
      const name = dto.name.trim();
      if (!name) {
        throw new BadRequestException('Asset name cannot be empty');
      }
      data.name = name;
    }
    if (dto.tags !== undefined) {
      data.tags = dto.tags;
    }
    if (dto.folderId !== undefined) {
      data.folderId = await this.resolveFolderId(organizationId, dto.folderId);
    }
    if (dto.defaultDurationSeconds !== undefined) {
      if (dto.defaultDurationSeconds < 1) {
        throw new BadRequestException('Duration must be at least 1 second');
      }
      data.defaultDurationSeconds = dto.defaultDurationSeconds;
    }

    if (Object.keys(data).length === 0) {
      return this.enrichAssetResponse(asset);
    }

    const updated = await this.prisma.asset.update({
      where: { id: assetId },
      data,
    });

    if (dto.name !== undefined || dto.defaultDurationSeconds !== undefined) {
      await this.playlistSync.bumpPlaylistsForAsset(assetId);
      await this.playlistSync.bumpLayoutsForAsset(assetId);
    }

    await this.auditService.log({
      actorUserId: actor.userId,
      organizationId,
      action: 'asset.updated',
      targetType: 'asset',
      targetId: assetId,
      summary: `${actor.email} updated asset ${updated.name}`,
      metadata: { folderId: updated.folderId ?? null, defaultDurationSeconds: updated.defaultDurationSeconds },
    });

    return this.enrichAssetResponse(updated);
  }

  // --- Folders ---------------------------------------------------------------

  async listFolders(
    actor: RequestActor,
    organizationId: string,
    parentId: string | null,
  ) {
    this.ensureOrganizationAccess(actor, organizationId);

    if (parentId) {
      await this.getFolderOrThrow(organizationId, parentId);
    }

    const folders = await this.prisma.assetFolder.findMany({
      where: { organizationId, parentId: parentId ?? null },
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { children: true, assets: true } },
      },
    });

    const breadcrumbs = await this.buildBreadcrumbs(organizationId, parentId);

    return {
      currentFolderId: parentId ?? null,
      breadcrumbs,
      folders: folders.map((folder) => ({
        id: folder.id,
        name: folder.name,
        parentId: folder.parentId,
        subfolderCount: folder._count.children,
        assetCount: folder._count.assets,
        createdAt: folder.createdAt,
        updatedAt: folder.updatedAt,
      })),
    };
  }

  async createFolder(actor: RequestActor, organizationId: string, dto: CreateFolderDto) {
    this.ensureOrganizationAccess(actor, organizationId);
    this.assertCanEdit(actor);

    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException('Folder name is required');
    }

    const parentId = dto.parentId ?? null;
    if (parentId) {
      await this.getFolderOrThrow(organizationId, parentId);
    }

    await this.assertFolderNameAvailable(organizationId, parentId, name);

    const folder = await this.prisma.assetFolder.create({
      data: { organizationId, name, parentId },
    });

    await this.auditService.log({
      actorUserId: actor.userId,
      organizationId,
      action: 'asset.folder.created',
      targetType: 'assetFolder',
      targetId: folder.id,
      summary: `${actor.email} created folder ${folder.name}`,
      metadata: { parentId },
    });

    return this.formatFolder(folder);
  }

  async updateFolder(
    actor: RequestActor,
    organizationId: string,
    folderId: string,
    dto: UpdateFolderDto,
  ) {
    this.ensureOrganizationAccess(actor, organizationId);
    this.assertCanEdit(actor);

    const folder = await this.getFolderOrThrow(organizationId, folderId);

    const nextName = dto.name !== undefined ? dto.name.trim() : folder.name;
    if (dto.name !== undefined && !nextName) {
      throw new BadRequestException('Folder name cannot be empty');
    }

    let nextParentId = folder.parentId;
    if (dto.parentId !== undefined) {
      nextParentId = dto.parentId ?? null;
      if (nextParentId) {
        if (nextParentId === folderId) {
          throw new BadRequestException('A folder cannot be its own parent');
        }
        await this.getFolderOrThrow(organizationId, nextParentId);
        await this.assertNotDescendant(organizationId, folderId, nextParentId);
      }
    }

    const nameChanged = nextName !== folder.name;
    const parentChanged = nextParentId !== folder.parentId;
    if (nameChanged || parentChanged) {
      await this.assertFolderNameAvailable(organizationId, nextParentId, nextName, folderId);
    }

    const updated = await this.prisma.assetFolder.update({
      where: { id: folderId },
      data: { name: nextName, parentId: nextParentId },
    });

    await this.auditService.log({
      actorUserId: actor.userId,
      organizationId,
      action: 'asset.folder.updated',
      targetType: 'assetFolder',
      targetId: folderId,
      summary: `${actor.email} updated folder ${updated.name}`,
      metadata: { name: updated.name, parentId: updated.parentId },
    });

    return this.formatFolder(updated);
  }

  async deleteFolder(actor: RequestActor, organizationId: string, folderId: string) {
    this.ensureOrganizationAccess(actor, organizationId);
    this.assertCanEdit(actor);

    const folder = await this.getFolderOrThrow(organizationId, folderId);

    // Deleting a folder cascades to its subfolders (DB-level onDelete: Cascade).
    // Assets within the folder (and any descendant folders) are preserved: their
    // folderId is set to null via onDelete: SetNull, so they move to the root.
    await this.prisma.assetFolder.delete({ where: { id: folderId } });

    await this.auditService.log({
      actorUserId: actor.userId,
      organizationId,
      action: 'asset.folder.deleted',
      targetType: 'assetFolder',
      targetId: folderId,
      summary: `${actor.email} deleted folder ${folder.name}`,
      metadata: { parentId: folder.parentId },
    });

    return { success: true };
  }

  private async resolveFolderId(
    organizationId: string,
    folderId: string | null | undefined,
  ): Promise<string | null> {
    if (folderId === null || folderId === undefined || folderId === '') {
      return null;
    }
    await this.getFolderOrThrow(organizationId, folderId);
    return folderId;
  }

  private async getFolderOrThrow(organizationId: string, folderId: string) {
    const folder = await this.prisma.assetFolder.findFirst({
      where: { id: folderId, organizationId },
    });
    if (!folder) {
      throw new NotFoundException('Folder not found');
    }
    return folder;
  }

  private async assertFolderNameAvailable(
    organizationId: string,
    parentId: string | null,
    name: string,
    excludeFolderId?: string,
  ) {
    const conflict = await this.prisma.assetFolder.findFirst({
      where: {
        organizationId,
        parentId: parentId ?? null,
        name,
        ...(excludeFolderId ? { id: { not: excludeFolderId } } : {}),
      },
      select: { id: true },
    });
    if (conflict) {
      throw new BadRequestException('A folder with this name already exists here');
    }
  }

  private async assertNotDescendant(
    organizationId: string,
    folderId: string,
    candidateParentId: string,
  ) {
    let cursor: string | null = candidateParentId;
    while (cursor) {
      if (cursor === folderId) {
        throw new BadRequestException('Cannot move a folder into one of its own subfolders');
      }
      const parent: { parentId: string | null } | null = await this.prisma.assetFolder.findFirst({
        where: { id: cursor, organizationId },
        select: { parentId: true },
      });
      cursor = parent?.parentId ?? null;
    }
  }

  private async buildBreadcrumbs(organizationId: string, folderId: string | null) {
    const breadcrumbs: { id: string; name: string }[] = [];
    let cursor: string | null = folderId;
    while (cursor) {
      const folder: { id: string; name: string; parentId: string | null } | null =
        await this.prisma.assetFolder.findFirst({
          where: { id: cursor, organizationId },
          select: { id: true, name: true, parentId: true },
        });
      if (!folder) break;
      breadcrumbs.unshift({ id: folder.id, name: folder.name });
      cursor = folder.parentId;
    }
    return breadcrumbs;
  }

  private formatFolder(folder: {
    id: string;
    name: string;
    parentId: string | null;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: folder.id,
      name: folder.name,
      parentId: folder.parentId,
      subfolderCount: 0,
      assetCount: 0,
      createdAt: folder.createdAt,
      updatedAt: folder.updatedAt,
    };
  }

  private async resolveAssetDownloadUrl(asset: {
    type: AssetType;
    status: AssetStatus;
    s3Key: string | null;
  }) {
    if (asset.type === AssetType.URL) return null;
    if (asset.status !== AssetStatus.READY || !asset.s3Key) return null;
    return this.s3.generateDownloadUrl(asset.s3Key);
  }

  private async failUpload(organizationId: string, assetId: string) {
    const asset = await this.prisma.$transaction(async tx => {
      await lockOrganization(tx, organizationId);
      const current = await tx.asset.findFirst({ where: { id: assetId, organizationId } });
      if (!current) throw new NotFoundException('Asset not found');
      if (current.status === AssetStatus.READY) throw new BadRequestException('Confirmed asset cannot be aborted');
      if (current.status === AssetStatus.UPLOADING) {
        await tx.asset.update({ where: { id: assetId }, data: { status: AssetStatus.ERROR } });
      }
      return current;
    });
    if (asset.s3Key) await this.deleteFailedObject(asset.s3Key, asset.createdAt);
  }

  private publishedAssetKey(key: string): string | null {
    const prefix = 'asset-uploads/';
    return key.startsWith(prefix) ? key.slice(prefix.length) : null;
  }

  private async scheduleObjectCleanup(key: string, uploadCreatedAt: Date, db: Prisma.TransactionClient = this.prisma) {
    if (this.s3.useLocalStorage) return;
    const deleteAfter = new Date(uploadCreatedAt.getTime() + UPLOAD_RESERVATION_MAX_AGE_MS);
    if (deleteAfter <= new Date()) return;
    await db.assetStorageCleanup.upsert({
      where: { key }, create: { key, deleteAfter }, update: { deleteAfter },
    });
  }

  private async deleteFailedObject(key: string, uploadCreatedAt: Date) {
    try {
      await this.scheduleObjectCleanup(key, uploadCreatedAt);
      await this.s3.deleteObject(key);
      const publishedKey = this.publishedAssetKey(key);
      if (publishedKey) await this.s3.deleteObject(publishedKey);
    } catch (error) {
      // The ERROR asset or cleanup record retains the key for a later retry.
      this.logger.error(`Failed to remove rejected upload ${key}`, error);
    }
  }

  private async deleteUploadedObject(key: string) {
    try {
      await this.s3.deleteObject(key);
    } catch (error) {
      this.logger.error(`Failed to remove staged upload ${key}`, error);
    }
  }

  private async cleanupExpiredUploads() {
    const cutoff = activeUploadCutoff();
    const expired = await this.prisma.asset.findMany({
      where: {
        s3Key: { not: null }, createdAt: { lt: cutoff },
        status: { in: [AssetStatus.UPLOADING, AssetStatus.ERROR] },
      },
      take: 100,
      orderBy: { createdAt: 'asc' },
    });
    for (const asset of expired) {
      try {
        const key = await this.prisma.$transaction(async tx => {
          await lockOrganization(tx, asset.organizationId);
          const current = await tx.asset.findUnique({ where: { id: asset.id } });
          if (!current || current.status === AssetStatus.READY ||
              current.createdAt >= cutoff || !current.s3Key) return null;
          if (current.status === AssetStatus.UPLOADING) {
            await tx.asset.update({ where: { id: asset.id }, data: { status: AssetStatus.ERROR } });
          }
          return current.s3Key;
        });
        if (!key) continue;
        await this.s3.deleteObject(key);
        const publishedKey = this.publishedAssetKey(key);
        if (publishedKey) await this.s3.deleteObject(publishedKey);
        await this.prisma.asset.updateMany({
          where: { id: asset.id, status: AssetStatus.ERROR, s3Key: key }, data: { s3Key: null },
        });
      } catch (error) {
        this.logger.error(`Failed to clean expired upload ${asset.id}`, error);
      }
    }

    const cleanup = await this.prisma.assetStorageCleanup.findMany({
      where: { deleteAfter: { lte: new Date() } }, take: 100,
      orderBy: { deleteAfter: 'asc' },
    });
    for (const item of cleanup) {
      try {
        await this.s3.deleteObject(item.key);
        await this.prisma.assetStorageCleanup.deleteMany({ where: { key: item.key } });
      } catch (error) {
        this.logger.error(`Failed to clean removed asset ${item.key}`, error);
      }
    }
  }

  private assertCanEdit(actor: RequestActor) {
    if (!actor.organization) return;
    if (actor.organization.role === 'ANALYST_VIEWER') {
      throw new ForbiddenException('Read-only access');
    }
  }

  private ensureOrganizationAccess(actor: RequestActor, organizationId: string) {
    // Platform admins can access any organization
    if (actor.platformRole === 'SUPER_ADMIN' || actor.platformRole === 'PLATFORM_ADMIN') {
      return;
    }

    // Regular users must have an active membership in this organization
    if (actor.organization?.id === organizationId) {
      return;
    }

    throw new ForbiddenException('No access to this organization');
  }

  private async enrichAssetResponse(asset: Record<string, unknown>) {
    const typed = asset as {
      type: AssetType;
      status: AssetStatus;
      s3Key: string | null;
      url: string | null;
      thumbnailS3Key?: string | null;
      documentFormat?: string | null;
      defaultDurationSeconds?: number | null;
    };

    const downloadUrl = await this.resolveAssetDownloadUrl(typed);
    const thumbnailUrl = await this.resolveAssetThumbnailUrl(typed);
    const fileUrl = typed.type === AssetType.URL ? typed.url : downloadUrl;

    return {
      ...this.formatAsset(asset),
      downloadUrl,
      thumbnailUrl,
      fileUrl,
      previewKind: getPreviewKind(typed.type, typed.documentFormat ?? null),
      durationSeconds: typed.defaultDurationSeconds ?? null,
    };
  }

  private async resolveAssetThumbnailUrl(asset: {
    type: AssetType;
    status: AssetStatus;
    s3Key: string | null;
    thumbnailS3Key?: string | null;
  }) {
    if (asset.status !== AssetStatus.READY) return null;
    const key = asset.thumbnailS3Key ?? (asset.type === AssetType.IMAGE ? asset.s3Key : null);
    if (!key) return null;
    return this.s3.generateDownloadUrl(key);
  }

  private formatAsset(asset: Record<string, unknown>) {
    return {
      id: asset.id,
      organizationId: asset.organizationId,
      folderId: asset.folderId ?? null,
      name: asset.name,
      type: asset.type,
      status: asset.status,
      mimeType: asset.mimeType,
      fileSize: asset.fileSize,
      url: asset.url ?? null,
      defaultDurationSeconds: asset.defaultDurationSeconds ?? null,
      documentFormat: asset.documentFormat ?? null,
      width: asset.width ?? null,
      height: asset.height ?? null,
      durationMs: asset.durationMs ?? null,
      tags: asset.tags ?? [],
      contentVersion: asset.contentVersion ?? 1,
      contentHash: asset.contentHash ?? null,
      uploadedBy: asset.uploadedBy ?? null,
      createdAt: asset.createdAt,
      updatedAt: asset.updatedAt,
    };
  }
}
