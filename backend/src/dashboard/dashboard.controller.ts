import { Router, Request } from 'express';
import { PrismaClient } from '@prisma/client';
import { requirePermission } from '../rbac/requirePermission';

const router = Router();
const prisma = new PrismaClient();

interface DashboardRequest extends Request {
  user?: { id: number; email: string; branchId: number | null; permissions: string[] };
}

function activeBranch(req: DashboardRequest, res: any): number | null {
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

router.get('/summary', requirePermission('members.view') as any, async (req: DashboardRequest, res) => {
  const branchId = activeBranch(req, res);
  if (branchId === null) return;

  try {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [totalMembers, activeMembers, inactiveMembers, newMembersThisMonth] = await Promise.all([
      prisma.member.count({ where: { branchId } }),
      prisma.member.count({ where: { branchId, membershipStatus: 'ACTIVE' } }),
      prisma.member.count({ where: { branchId, membershipStatus: 'INACTIVE' } }),
      prisma.member.count({ where: { branchId, createdAt: { gte: monthStart } } }),
    ]);

    const data: Record<string, unknown> = {
      members: { total: totalMembers, active: activeMembers, inactive: inactiveMembers, newThisMonth: newMembersThisMonth },
    };

    // Only expose attendance statistics when the caller also has attendance.view.
    if (req.user?.permissions.includes('attendance.view')) {
      const [sessionsThisMonth, latestSession] = await Promise.all([
        prisma.attendanceSession.count({ where: { branchId, serviceDate: { gte: monthStart } } }),
        prisma.attendanceSession.findFirst({
          where: { branchId },
          orderBy: [{ serviceDate: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            title: true,
            serviceDate: true,
            records: { select: { status: true } },
          },
        }),
      ]);

      const statusCounts = { present: 0, late: 0, absent: 0, excused: 0 };
      for (const record of latestSession?.records ?? []) {
        if (record.status === 'PRESENT') statusCounts.present += 1;
        else if (record.status === 'LATE') statusCounts.late += 1;
        else if (record.status === 'ABSENT') statusCounts.absent += 1;
        else if (record.status === 'EXCUSED') statusCounts.excused += 1;
      }

      data.attendance = {
        sessionsThisMonth,
        latestService: latestSession ? {
          id: latestSession.id,
          title: latestSession.title,
          serviceDate: latestSession.serviceDate,
          totalMarked: latestSession.records.length,
          ...statusCounts,
        } : null,
      };
    }

    return res.json({ success: true, data });
  } catch (error) {
    console.error('Dashboard summary failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to retrieve dashboard summary' } });
  }
});

export default router;
