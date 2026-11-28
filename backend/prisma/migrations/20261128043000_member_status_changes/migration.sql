CREATE TABLE "MemberStatusChange" (
  "id" SERIAL NOT NULL,
  "memberId" INTEGER NOT NULL,
  "branchId" INTEGER NOT NULL,
  "changedById" INTEGER NOT NULL,
  "previousStatus" TEXT NOT NULL,
  "newStatus" TEXT NOT NULL,
  "reason" TEXT,
  "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MemberStatusChange_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MemberStatusChange_memberId_changedAt_idx" ON "MemberStatusChange"("memberId", "changedAt");
CREATE INDEX "MemberStatusChange_branchId_changedAt_idx" ON "MemberStatusChange"("branchId", "changedAt");
CREATE INDEX "MemberStatusChange_changedById_changedAt_idx" ON "MemberStatusChange"("changedById", "changedAt");

ALTER TABLE "MemberStatusChange" ADD CONSTRAINT "MemberStatusChange_memberId_fkey"
  FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberStatusChange" ADD CONSTRAINT "MemberStatusChange_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberStatusChange" ADD CONSTRAINT "MemberStatusChange_changedById_fkey"
  FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "MemberStatusChange" ("memberId", "branchId", "changedById", "previousStatus", "newStatus", "reason", "changedAt")
SELECT mt."sourceMemberId", mt."sourceBranchId", mt."transferredById", 'UNKNOWN', 'TRANSFERRED', mt."reason", mt."transferredAt"
FROM "MemberTransfer" mt;
