import { Router, Request } from 'express';
import { body, validationResult } from 'express-validator';
import { prisma } from '../lib/prisma';
import { requirePermission } from '../rbac/requirePermission';

const router = Router();

interface MemberRequest extends Request {
  user?: { id: number; email: string; branchId: number | null; permissions: string[] };
}

function positiveId(value: unknown): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function activeBranch(req: MemberRequest, res: any): number | null {
  if (!req.user) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authenticated user context is missing' } });
    return null;
  }
  if (req.user.branchId === null) {
    res.status(400).json({ success: false, error: { code: 'BRANCH_CONTEXT_REQUIRED', message: 'Select a branch using X-Branch-Id' } });
    return null;
  }
  return req.user.branchId;
}

const memberSelect = {
  id: true, branchId: true, firstName: true, lastName: true, middleName: true,
  gender: true, dateOfBirth: true, phone: true, email: true, address: true,
  maritalStatus: true, membershipStatus: true, joinedAt: true, createdAt: true, updatedAt: true,
};

router.get('/', requirePermission('members.view') as any, async (req: MemberRequest, res) => {
  const branchId = activeBranch(req, res);
  if (branchId === null) return;
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const members = await prisma.member.findMany({
      where: {
        branchId,
        ...(search ? { OR: [
          { firstName: { contains: search, mode: 'insensitive' as const } },
          { lastName: { contains: search, mode: 'insensitive' as const } },
          { phone: { contains: search } },
          { email: { contains: search, mode: 'insensitive' as const } },
        ] } : {}),
      },
      select: memberSelect,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
      take: 200,
    });
    return res.json({ success: true, data: members });
  } catch (error) {
    console.error('Member list failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to retrieve members' } });
  }
});



router.get('/export', requirePermission('members.view') as any, async (req: MemberRequest, res) => {
  const branchId = activeBranch(req, res);
  if (branchId === null) return;
  try {
    const members = await prisma.member.findMany({
      where: { branchId },
      select: memberSelect,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
    });
    return res.json({ success: true, data: members });
  } catch (error) {
    console.error('Member export failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to export members' } });
  }
});

router.get('/report', requirePermission('members.view') as any, async (req: MemberRequest, res) => {
  const branchId = activeBranch(req, res);
  if (branchId === null) return;
  try {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [total, grouped, joinedThisMonth] = await Promise.all([
      prisma.member.count({ where: { branchId } }),
      prisma.member.groupBy({
        by: ['membershipStatus'],
        where: { branchId },
        _count: { _all: true },
      }),
      prisma.member.count({
        where: { branchId, joinedAt: { gte: monthStart } },
      }),
    ]);
    const counts = new Map(grouped.map((item) => [item.membershipStatus, item._count._all]));
    const statuses = ['ACTIVE', 'INACTIVE', 'TRANSFERRED', 'DECEASED'] as const;
    const byStatus = Object.fromEntries(statuses.map((status) => [status, counts.get(status) ?? 0]));
    return res.json({
      success: true,
      data: {
        total,
        byStatus,
        joinedThisMonth,
        generatedAt: now.toISOString(),
      },
    });
  } catch (error) {
    console.error('Member report failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to generate member report' } });
  }
});

router.post(
  '/',
  requirePermission('members.create') as any,
  body('firstName').isString().trim().isLength({ min: 1, max: 100 }),
  body('lastName').isString().trim().isLength({ min: 1, max: 100 }),
  body('middleName').optional({ nullable: true }).isString().trim().isLength({ max: 100 }),
  body('gender').optional({ nullable: true }).isString().trim().isLength({ max: 30 }),
  body('dateOfBirth').optional({ nullable: true }).isISO8601({ strict: true }),
  body('phone').optional({ nullable: true }).isString().trim().isLength({ max: 40 }),
  body('email').optional({ nullable: true }).isEmail().normalizeEmail(),
  body('address').optional({ nullable: true }).isString().trim().isLength({ max: 500 }),
  body('maritalStatus').optional({ nullable: true }).isString().trim().isLength({ max: 30 }),
  body('membershipStatus').optional().isIn(['ACTIVE', 'INACTIVE', 'DECEASED']),
  body('joinedAt').optional({ nullable: true }).isISO8601({ strict: true }),
  async (req: MemberRequest, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: errors.array() } });
    const branchId = activeBranch(req, res);
    if (branchId === null) return;
    try {
      const toDate = (value: unknown) => (value ? new Date(String(value)) : null);
      // Build the create payload from explicitly supported fields; never pass the request
      // body directly to Prisma (which would permit client-supplied IDs and timestamps).
      const member = await prisma.member.create({
        data: {
          branchId,
          firstName: req.body.firstName,
          lastName: req.body.lastName,
          middleName: req.body.middleName ?? null,
          gender: req.body.gender ?? null,
          dateOfBirth: toDate(req.body.dateOfBirth),
          phone: req.body.phone ?? null,
          email: req.body.email ?? null,
          address: req.body.address ?? null,
          maritalStatus: req.body.maritalStatus ?? null,
          ...(req.body.membershipStatus !== undefined ? { membershipStatus: req.body.membershipStatus } : {}),
          joinedAt: toDate(req.body.joinedAt),
        },
        select: memberSelect,
      });
      return res.status(201).json({ success: true, data: member });
    } catch (error) {
      console.error('Member creation failed', error);
      return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to create member' } });
    }
  },
);


async function hasBranchPermission(userId: number, branchId: number, permissionName: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      roles: {
        select: {
          branchId: true,
          role: { select: { rolePermission: { select: { branchId: true, permission: { select: { name: true } } } } } },
        },
      },
    },
  });
  if (!user) return false;
  return user.roles.some((assignment) =>
    (assignment.branchId === null || assignment.branchId === branchId) &&
    assignment.role.rolePermission.some((grant) =>
      (grant.branchId === null || grant.branchId === branchId) && grant.permission.name === permissionName,
    ),
  );
}

router.post(
  '/:memberId/transfer',
  requirePermission('members.transfer') as any,
  body('destinationBranchId').isInt({ min: 1 }),
  body('reason').optional({ nullable: true }).isString().trim().isLength({ max: 500 }),
  async (req: MemberRequest, res) => {
    const errors = validationResult(req);
    const sourceBranchId = activeBranch(req, res);
    const memberId = positiveId(req.params.memberId);
    if (sourceBranchId === null) return;
    if (!errors.isEmpty() || memberId === null) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Provide a valid member ID and destination branch' } });
    }
    const destinationBranchId = positiveId(req.body.destinationBranchId);
    if (destinationBranchId === null || destinationBranchId === sourceBranchId) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_DESTINATION', message: 'Destination must be a different valid branch' } });
    }
    try {
      const destination = await prisma.branch.findUnique({ where: { id: destinationBranchId }, select: { id: true } });
      if (!destination) return res.status(404).json({ success: false, error: { code: 'BRANCH_NOT_FOUND', message: 'Destination branch was not found' } });
      if (!req.user || !(await hasBranchPermission(req.user.id, destinationBranchId, 'members.transfer'))) {
        return res.status(403).json({ success: false, error: { code: 'DESTINATION_PERMISSION_REQUIRED', message: 'You must also have member-transfer permission in the destination branch' } });
      }

      const result = await prisma.$transaction(async (tx) => {
        const source = await tx.member.findFirst({ where: { id: memberId, branchId: sourceBranchId }, select: memberSelect });
        if (!source) return { kind: 'NOT_FOUND' as const };
        if (source.membershipStatus === 'TRANSFERRED') return { kind: 'ALREADY_TRANSFERRED' as const };
        if (source.membershipStatus === 'DECEASED') return { kind: 'DECEASED' as const };

        const destinationMember = await tx.member.create({
          data: {
            branchId: destinationBranchId,
            firstName: source.firstName,
            lastName: source.lastName,
            middleName: source.middleName,
            gender: source.gender,
            dateOfBirth: source.dateOfBirth,
            phone: source.phone,
            email: source.email,
            address: source.address,
            maritalStatus: source.maritalStatus,
            membershipStatus: 'ACTIVE',
            joinedAt: source.joinedAt,
          },
          select: memberSelect,
        });
        await tx.member.update({
          where: { id: source.id },
          data: { membershipStatus: 'TRANSFERRED' },
        });
        await tx.memberStatusChange.create({
          data: {
            memberId: source.id,
            branchId: sourceBranchId,
            changedById: req.user!.id,
            previousStatus: source.membershipStatus,
            newStatus: 'TRANSFERRED',
            reason: typeof req.body.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim() : 'Branch transfer',
          },
        });
        const transfer = await tx.memberTransfer.create({
          data: {
            sourceMemberId: source.id,
            destinationMemberId: destinationMember.id,
            sourceBranchId,
            destinationBranchId,
            transferredById: req.user!.id,
            reason: typeof req.body.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim() : null,
          },
          select: {
            id: true, sourceMemberId: true, destinationMemberId: true,
            sourceBranchId: true, destinationBranchId: true, reason: true, transferredAt: true,
            transferredBy: { select: { id: true, fullName: true, email: true } },
            sourceBranch: { select: { id: true, name: true } },
            destinationBranch: { select: { id: true, name: true } },
          },
        });
        return { kind: 'SUCCESS' as const, transfer, destinationMember };
      });

      if (result.kind === 'NOT_FOUND') return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Member was not found in this branch' } });
      if (result.kind === 'ALREADY_TRANSFERRED') return res.status(409).json({ success: false, error: { code: 'MEMBER_ALREADY_TRANSFERRED', message: 'This member has already been transferred' } });
      if (result.kind === 'DECEASED') return res.status(409).json({ success: false, error: { code: 'MEMBER_NOT_TRANSFERABLE', message: 'A deceased member cannot be transferred' } });
      return res.status(201).json({ success: true, data: result });
    } catch (error) {
      console.error('Member transfer failed', error);
      return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to transfer member' } });
    }
  },
);


router.post(
  '/:memberId/status',
  requirePermission('members.status.update') as any,
  body('status').isIn(['ACTIVE', 'INACTIVE', 'DECEASED']),
  body('reason').optional({ nullable: true }).isString().trim().isLength({ max: 500 }),
  async (req: MemberRequest, res) => {
    const errors = validationResult(req);
    const branchId = activeBranch(req, res);
    const memberId = positiveId(req.params.memberId);
    if (branchId === null) return;
    if (!errors.isEmpty() || memberId === null) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Provide a valid status and member ID' } });
    }
    try {
      const result = await prisma.$transaction(async (tx) => {
        const member = await tx.member.findFirst({
          where: { id: memberId, branchId },
          select: { id: true, membershipStatus: true },
        });
        if (!member) return { kind: 'NOT_FOUND' as const };
        if (member.membershipStatus === 'TRANSFERRED') return { kind: 'TRANSFERRED' as const };
        if (member.membershipStatus === 'DECEASED') return { kind: 'DECEASED' as const };
        const nextStatus = String(req.body.status);
        if (nextStatus === member.membershipStatus) return { kind: 'UNCHANGED' as const };
        const allowed = member.membershipStatus === 'ACTIVE'
          ? ['INACTIVE', 'DECEASED']
          : ['ACTIVE', 'DECEASED'];
        if (!allowed.includes(nextStatus)) return { kind: 'INVALID_TRANSITION' as const };
        const updated = await tx.member.update({
          where: { id: member.id },
          data: { membershipStatus: nextStatus },
          select: memberSelect,
        });
        const audit = await tx.memberStatusChange.create({
          data: {
            memberId: member.id,
            branchId,
            changedById: req.user!.id,
            previousStatus: member.membershipStatus,
            newStatus: nextStatus,
            reason: typeof req.body.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim() : null,
          },
          select: {
            id: true, previousStatus: true, newStatus: true, reason: true, changedAt: true,
            changedBy: { select: { id: true, fullName: true, email: true } },
          },
        });
        return { kind: 'SUCCESS' as const, member: updated, audit };
      });
      if (result.kind === 'NOT_FOUND') return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Member was not found in this branch' } });
      if (result.kind === 'TRANSFERRED') return res.status(409).json({ success: false, error: { code: 'MEMBER_TRANSFERRED_READ_ONLY', message: 'Transferred source records cannot change status' } });
      if (result.kind === 'DECEASED') return res.status(409).json({ success: false, error: { code: 'MEMBER_STATUS_TERMINAL', message: 'A deceased member status cannot be changed' } });
      if (result.kind === 'UNCHANGED') return res.status(409).json({ success: false, error: { code: 'STATUS_UNCHANGED', message: 'Member already has the requested status' } });
      if (result.kind === 'INVALID_TRANSITION') return res.status(400).json({ success: false, error: { code: 'INVALID_STATUS_TRANSITION', message: 'The requested membership status transition is not allowed' } });
      return res.json({ success: true, data: result });
    } catch (error) {
      console.error('Member status update failed', error);
      return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to update member status' } });
    }
  },
);

router.get('/:memberId/attendance', requirePermission('members.view') as any, async (req: MemberRequest, res) => {
  const branchId = activeBranch(req, res);
  const memberId = positiveId(req.params.memberId);
  if (branchId === null) return;
  if (memberId === null) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Member ID must be a positive integer' } });

  const parsePositiveInteger = (value: unknown, fallback: number, maximum: number) => {
    if (value === undefined) return fallback;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= maximum ? parsed : null;
  };
  const page = parsePositiveInteger(req.query.page, 1, 1000000);
  const pageSize = parsePositiveInteger(req.query.pageSize, 25, 100);
  if (page === null || pageSize === null) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Page must be a positive integer and pageSize must be between 1 and 100' } });
  }

  try {
    const member = await prisma.member.findFirst({ where: { id: memberId, branchId }, select: { id: true } });
    if (!member) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Member was not found in this branch' } });

    const where = { memberId, session: { is: { branchId } } };
    const [totalRecords, grouped, records] = await Promise.all([
      prisma.attendanceRecord.count({ where }),
      prisma.attendanceRecord.groupBy({ by: ['status'], where, _count: { _all: true } }),
      prisma.attendanceRecord.findMany({
        where,
        select: {
          id: true, status: true, markedAt: true,
          session: { select: { id: true, title: true, serviceDate: true, serviceType: true } },
        },
        orderBy: [{ session: { serviceDate: 'desc' } }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    const statusCounts = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
    for (const item of grouped) {
      if (Object.prototype.hasOwnProperty.call(statusCounts, item.status)) {
        statusCounts[item.status as keyof typeof statusCounts] = item._count._all;
      }
    }
    return res.json({ success: true, data: {
      totalRecords, statusCounts, records,
      pagination: { page, pageSize, totalRecords, totalPages: Math.ceil(totalRecords / pageSize) },
    } });
  } catch (error) {
    console.error('Member attendance history failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to retrieve member attendance history' } });
  }
});

router.get('/:memberId/status-history', requirePermission('members.view') as any, async (req: MemberRequest, res) => {
  const branchId = activeBranch(req, res);
  const memberId = positiveId(req.params.memberId);
  if (branchId === null) return;
  if (memberId === null) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Member ID must be a positive integer' } });
  try {
    const member = await prisma.member.findFirst({ where: { id: memberId, branchId }, select: { id: true } });
    if (!member) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Member was not found in this branch' } });
    const history = await prisma.memberStatusChange.findMany({
      where: { memberId, branchId },
      select: {
        id: true, previousStatus: true, newStatus: true, reason: true, changedAt: true,
        changedBy: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
    });
    return res.json({ success: true, data: history });
  } catch (error) {
    console.error('Member status history failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to retrieve member status history' } });
  }
});

router.get('/transfers/report/export', requirePermission('members.view') as any, async (req: MemberRequest, res) => {
  const branchId = activeBranch(req, res);
  if (branchId === null) return;
  try {
    const records = await prisma.memberTransfer.findMany({
      where: { OR: [{ sourceBranchId: branchId }, { destinationBranchId: branchId }] },
      select: {
        id: true, sourceBranchId: true, destinationBranchId: true, reason: true, transferredAt: true,
        sourceBranch: { select: { name: true } },
        destinationBranch: { select: { name: true } },
        transferredBy: { select: { fullName: true, email: true } },
        sourceMember: { select: { firstName: true, lastName: true } },
        destinationMember: { select: { firstName: true, lastName: true } },
      },
      orderBy: [{ transferredAt: 'desc' }, { id: 'desc' }],
    });
    const cell = (value: unknown) => {
      const raw = value == null ? '' : value instanceof Date ? value.toISOString() : String(value);
      const safe = /^[=+@\-\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = [
      ['Transfer ID', 'Direction', 'Member', 'Other branch', 'Source branch', 'Destination branch', 'Transferred at', 'Recorded by', 'Recorder email', 'Reason'],
      ...records.map((item) => {
        const outgoing = item.sourceBranchId === branchId;
        const member = outgoing ? item.sourceMember : item.destinationMember;
        return [
          item.id, outgoing ? 'Outgoing' : 'Incoming',
          `${member.firstName} ${member.lastName}`,
          outgoing ? item.destinationBranch.name : item.sourceBranch.name,
          item.sourceBranch.name, item.destinationBranch.name, item.transferredAt,
          item.transferredBy.fullName || item.transferredBy.email,
          item.transferredBy.email, item.reason,
        ];
      }),
    ];
    const csv = rows.map((row) => row.map(cell).join(',')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="branch-transfer-report.csv"');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send('\uFEFF' + csv);
  } catch (error) {
    console.error('Member transfer report export failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to export member transfer report' } });
  }
});

router.get('/transfers/report', requirePermission('members.view') as any, async (req: MemberRequest, res) => {
  const branchId = activeBranch(req, res);
  if (branchId === null) return;
  try {
    const parsePositiveInteger = (value: unknown, fallback: number, maximum: number) => {
      if (value === undefined) return fallback;
      const parsed = Number(value);
      return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= maximum ? parsed : null;
    };
    const page = parsePositiveInteger(req.query.page, 1, 1000000);
    const pageSize = parsePositiveInteger(req.query.pageSize, 25, 100);
    if (page === null || pageSize === null) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Page must be a positive integer and pageSize must be between 1 and 100' } });
    }
    const baseWhere = { OR: [{ sourceBranchId: branchId }, { destinationBranchId: branchId }] };
    const [outgoing, incoming, filteredTotal, records] = await Promise.all([
      prisma.memberTransfer.count({ where: { sourceBranchId: branchId } }),
      prisma.memberTransfer.count({ where: { destinationBranchId: branchId } }),
      prisma.memberTransfer.count({ where: baseWhere }),
      prisma.memberTransfer.findMany({
        where: baseWhere,
        select: {
          id: true, sourceMemberId: true, destinationMemberId: true, sourceBranchId: true,
          destinationBranchId: true, reason: true, transferredAt: true,
          sourceBranch: { select: { id: true, name: true } },
          destinationBranch: { select: { id: true, name: true } },
          transferredBy: { select: { id: true, fullName: true, email: true } },
          sourceMember: { select: { firstName: true, lastName: true } },
          destinationMember: { select: { firstName: true, lastName: true } },
        },
        orderBy: [{ transferredAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return res.json({ success: true, data: {
      outgoing, incoming, total: outgoing + incoming, records,
      pagination: { page, pageSize, totalRecords: filteredTotal, totalPages: Math.ceil(filteredTotal / pageSize) },
      generatedAt: new Date().toISOString(),
    } });
  } catch (error) {
    console.error('Member transfer report failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to generate member transfer report' } });
  }
});

router.get('/:memberId/transfers', requirePermission('members.view') as any, async (req: MemberRequest, res) => {
  const branchId = activeBranch(req, res);
  const memberId = positiveId(req.params.memberId);
  if (branchId === null) return;
  if (memberId === null) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Member ID must be a positive integer' } });
  try {
    const member = await prisma.member.findFirst({ where: { id: memberId, branchId }, select: { id: true } });
    if (!member) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Member was not found in this branch' } });
    const transfers = await prisma.memberTransfer.findMany({
      where: { OR: [{ sourceMemberId: memberId }, { destinationMemberId: memberId }] },
      select: {
        id: true, sourceMemberId: true, destinationMemberId: true, reason: true, transferredAt: true,
        sourceBranch: { select: { id: true, name: true } },
        destinationBranch: { select: { id: true, name: true } },
        transferredBy: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: [{ transferredAt: 'desc' }, { id: 'desc' }],
    });
    return res.json({ success: true, data: transfers });
  } catch (error) {
    console.error('Member transfer history failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to retrieve member transfer history' } });
  }
});

router.get('/:memberId', requirePermission('members.view') as any, async (req: MemberRequest, res) => {
  const branchId = activeBranch(req, res);
  const memberId = positiveId(req.params.memberId);
  if (branchId === null) return;
  if (memberId === null) return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Member ID must be a positive integer' } });
  try {
    const member = await prisma.member.findFirst({ where: { id: memberId, branchId }, select: memberSelect });
    if (!member) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Member was not found in this branch' } });
    return res.json({ success: true, data: member });
  } catch (error) {
    console.error('Member retrieval failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to retrieve member' } });
  }
});

router.patch(
  '/:memberId',
  requirePermission('members.update') as any,
  body('firstName').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('lastName').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('middleName').optional({ nullable: true }).isString().trim().isLength({ max: 100 }),
  body('gender').optional({ nullable: true }).isString().trim().isLength({ max: 30 }),
  body('dateOfBirth').optional({ nullable: true }).isISO8601({ strict: true }),
  body('phone').optional({ nullable: true }).isString().trim().isLength({ max: 40 }),
  body('email').optional({ nullable: true }).isEmail().normalizeEmail(),
  body('address').optional({ nullable: true }).isString().trim().isLength({ max: 500 }),
  body('maritalStatus').optional({ nullable: true }).isString().trim().isLength({ max: 30 }),
  body('membershipStatus').optional().isIn(['ACTIVE', 'INACTIVE', 'DECEASED']),
  body('joinedAt').optional({ nullable: true }).isISO8601({ strict: true }),
  async (req: MemberRequest, res) => {
    const errors = validationResult(req);
    const memberId = positiveId(req.params.memberId);
    if (!errors.isEmpty() || memberId === null || !Object.keys(req.body).length) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Provide a valid member ID and at least one valid field' } });
    }
    const branchId = activeBranch(req, res);
    if (branchId === null) return;
    if (Object.prototype.hasOwnProperty.call(req.body, 'membershipStatus')) {
      return res.status(400).json({ success: false, error: { code: 'STATUS_WORKFLOW_REQUIRED', message: 'Use POST /members/:memberId/status to change membership status' } });
    }
    const allowed = ['firstName', 'lastName', 'middleName', 'gender', 'dateOfBirth', 'phone', 'email', 'address', 'maritalStatus', 'joinedAt'];
    const data: Record<string, unknown> = {};
    for (const key of allowed) if (Object.prototype.hasOwnProperty.call(req.body, key)) data[key] = req.body[key];
    if (data.dateOfBirth) data.dateOfBirth = new Date(String(data.dateOfBirth));
    if (data.joinedAt) data.joinedAt = new Date(String(data.joinedAt));
    try {
      const existing = await prisma.member.findFirst({ where: { id: memberId, branchId }, select: { id: true, membershipStatus: true } });
      if (!existing) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Member was not found in this branch' } });
      if (existing.membershipStatus === 'TRANSFERRED') {
        return res.status(409).json({ success: false, error: { code: 'MEMBER_TRANSFERRED_READ_ONLY', message: 'Transferred source records are read-only; update the member record in the destination branch' } });
      }
      const member = await prisma.member.update({ where: { id: memberId }, data, select: memberSelect });
      return res.json({ success: true, data: member });
    } catch (error) {
      console.error('Member update failed', error);
      return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to update member' } });
    }
  },
);

export default router;
