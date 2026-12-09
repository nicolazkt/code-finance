BEGIN;

ALTER TABLE "User"
  ADD COLUMN "passwordHash" VARCHAR(180),
  ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "user_password_requires_email"
    CHECK ("passwordHash" IS NULL OR "authEmail" IS NOT NULL),
  ADD CONSTRAINT "user_session_version_nonnegative" CHECK ("sessionVersion" >= 0);

CREATE TABLE "LoginAttempt" (
  "bucket" VARCHAR(24) PRIMARY KEY,
  "attempts" INTEGER NOT NULL CHECK ("attempts" BETWEEN 1 AND 30),
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);

COMMIT;
