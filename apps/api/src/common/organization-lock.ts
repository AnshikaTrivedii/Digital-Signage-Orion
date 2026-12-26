import { NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
/** All quota writers use the same row lock, including legacy customer routes. */
export async function lockOrganization(
  tx: Prisma.TransactionClient,
  organizationId: string,
) {
  const rows = await tx.$queryRaw<
    Array<{ id: string }>
  >`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`;
  if (!rows.length) throw new NotFoundException("Organization not found");
}
