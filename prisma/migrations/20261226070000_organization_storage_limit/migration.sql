BEGIN;

-- Existing organizations remain unlimited until a platform admin assigns a limit.
ALTER TABLE "Organization" ADD COLUMN "storageLimitBytes" BIGINT;

-- Quota reads scan ready assets and active upload reservations by organization.
CREATE INDEX "Asset_organizationId_status_createdAt_idx"
  ON "Asset"("organizationId", "status", "createdAt");

CREATE TABLE "AssetStorageCleanup" (
  "key" TEXT NOT NULL PRIMARY KEY,
  "deleteAfter" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AssetStorageCleanup_deleteAfter_idx" ON "AssetStorageCleanup"("deleteAfter");

COMMIT;
