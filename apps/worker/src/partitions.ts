import type { PrismaClient } from '@prisma/client';

export async function maintainPopPartitions(prisma: PrismaClient) {
  await prisma.$transaction(async (tx) => {
    // Multiple combined app instances run workers; only one may create/drop partitions.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1736943001)::text`;
    await tx.$executeRaw`SELECT orion_ensure_pop_partitions(14, 30)`;
    await tx.$executeRaw`SELECT orion_drop_old_pop_partitions(30)`;
  }, { timeout: 120_000 });
}
