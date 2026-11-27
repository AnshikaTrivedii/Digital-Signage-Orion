-- Unblock Render when Prisma reports P3009 on an abandoned PoP partition
-- migration that is not in this repo:
--   20260915120000_partition_proof_of_play_logs
--
-- Run in Supabase → SQL Editor, then Manual Deploy on Render.
-- Do not roll back 20260811160000_scheduling_module; that one is applied.

DELETE FROM "_prisma_migrations"
WHERE migration_name = '20260915120000_partition_proof_of_play_logs'
  AND finished_at IS NULL;
