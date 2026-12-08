-- Account suspension/reactivation support. Existing accounts remain enabled.
ALTER TABLE "User"
  ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "disabledAt" TIMESTAMPTZ;

CREATE INDEX "User_isActive_idx" ON "User" ("isActive");
