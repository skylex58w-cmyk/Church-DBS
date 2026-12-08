CREATE TABLE "MemberTransfer" (
  "id" SERIAL NOT NULL,
  "sourceMemberId" INTEGER NOT NULL,
  "destinationMemberId" INTEGER NOT NULL,
  "sourceBranchId" INTEGER NOT NULL,
  "destinationBranchId" INTEGER NOT NULL,
  "transferredById" INTEGER NOT NULL,
  "reason" TEXT,
  "transferredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MemberTransfer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MemberTransfer_sourceMemberId_key" ON "MemberTransfer"("sourceMemberId");
CREATE UNIQUE INDEX "MemberTransfer_destinationMemberId_key" ON "MemberTransfer"("destinationMemberId");
CREATE INDEX "MemberTransfer_sourceBranchId_transferredAt_idx" ON "MemberTransfer"("sourceBranchId", "transferredAt");
CREATE INDEX "MemberTransfer_destinationBranchId_transferredAt_idx" ON "MemberTransfer"("destinationBranchId", "transferredAt");
CREATE INDEX "MemberTransfer_transferredById_transferredAt_idx" ON "MemberTransfer"("transferredById", "transferredAt");

ALTER TABLE "MemberTransfer" ADD CONSTRAINT "MemberTransfer_sourceMemberId_fkey"
  FOREIGN KEY ("sourceMemberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberTransfer" ADD CONSTRAINT "MemberTransfer_destinationMemberId_fkey"
  FOREIGN KEY ("destinationMemberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberTransfer" ADD CONSTRAINT "MemberTransfer_sourceBranchId_fkey"
  FOREIGN KEY ("sourceBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberTransfer" ADD CONSTRAINT "MemberTransfer_destinationBranchId_fkey"
  FOREIGN KEY ("destinationBranchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberTransfer" ADD CONSTRAINT "MemberTransfer_transferredById_fkey"
  FOREIGN KEY ("transferredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
