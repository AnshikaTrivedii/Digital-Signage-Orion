import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

export const UPLOAD_URL_TTL_SECONDS = 900;
// Leave time for an upload that began just before its signed URL expired.
export const UPLOAD_RESERVATION_MAX_AGE_MS = 60 * 60 * 1000;
export const MAX_ASSET_BYTES = 524_288_000;

type QueryClient = Prisma.TransactionClient | PrismaService;

export type StorageTotals = { usedBytes: bigint; reservedBytes: bigint };

export function activeUploadCutoff(now = new Date()): Date {
  return new Date(now.getTime() - UPLOAD_RESERVATION_MAX_AGE_MS);
}

export async function getStorageTotals(
  db: QueryClient,
  organizationId: string,
  now = new Date(),
): Promise<StorageTotals> {
  const cutoff = activeUploadCutoff(now);
  // Prisma sends a JS Date with a time zone. Asset.createdAt stores a UTC timestamp without one.
  const rows = await db.$queryRaw<Array<{ usedBytes: bigint; reservedBytes: bigint }>>`
    SELECT
      COALESCE(SUM("fileSize") FILTER (WHERE "status" = 'READY' AND "type" <> 'URL'), 0)::bigint AS "usedBytes",
      COALESCE(SUM("fileSize") FILTER (
        WHERE "status" = 'UPLOADING' AND "createdAt" >= (${cutoff}::timestamptz AT TIME ZONE 'UTC')
      ), 0)::bigint AS "reservedBytes"
    FROM "Asset" WHERE "organizationId" = ${organizationId}
  `;
  return rows[0] ?? { usedBytes: 0n, reservedBytes: 0n };
}

export function storageQuotaResponse(limitBytes: bigint | null, totals: StorageTotals) {
  const remaining = limitBytes === null
    ? null
    : limitBytes > totals.usedBytes + totals.reservedBytes
      ? limitBytes - totals.usedBytes - totals.reservedBytes
      : 0n;
  return {
    limitBytes: limitBytes?.toString() ?? null,
    usedBytes: totals.usedBytes.toString(),
    reservedBytes: totals.reservedBytes.toString(),
    remainingBytes: remaining?.toString() ?? null,
  };
}
