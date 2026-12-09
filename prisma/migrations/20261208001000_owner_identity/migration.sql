BEGIN;

ALTER TABLE "User"
  ADD COLUMN "authEmail" VARCHAR(320),
  ADD COLUMN "googleSubject" VARCHAR(255);

CREATE UNIQUE INDEX "User_authEmail_key" ON "User"("authEmail");
CREATE UNIQUE INDEX "User_googleSubject_key" ON "User"("googleSubject");

ALTER TABLE "User"
  ADD CONSTRAINT "user_auth_email_canonical"
    CHECK ("authEmail" IS NULL OR ("authEmail" = lower(btrim("authEmail")) AND length("authEmail") > 0)),
  ADD CONSTRAINT "user_google_subject_has_owner_email"
    CHECK ("googleSubject" IS NULL OR ("authEmail" IS NOT NULL AND length("googleSubject") > 0));

COMMIT;
