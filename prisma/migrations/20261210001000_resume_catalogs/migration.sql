BEGIN;

ALTER TABLE "SyncCheckpoint" ADD COLUMN "catalogToken" UUID;
ALTER TABLE "Account" ADD COLUMN "catalogToken" UUID;
ALTER TABLE "Investment" ADD COLUMN "catalogToken" UUID;

COMMIT;
