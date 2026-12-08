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


router.get('/trends', requirePermission('members.view') as any, async (req: DashboardRequest, res) => {
  const branchId = activeBranch(req, res);
  if (branchId === null) return;

  try {
    const now = new Date();
    const currentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const firstMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

    const memberRows = await prisma.$queryRaw<Array<{ month: string; total: bigint }>>`
      SELECT to_char(date_trunc('month', "createdAt"), 'YYYY-MM') AS month,
             COUNT(*)::bigint AS total
      FROM "Member"
      WHERE "branchId" = ${branchId}
        AND "createdAt" >= ${firstMonth}
        AND "createdAt" < ${nextMonth}
      GROUP BY 1
      ORDER BY 1
    `;

    const monthKeys: string[] = [];
    for (let offset = 0; offset < 6; offset += 1) {
      const date = new Date(Date.UTC(firstMonth.getUTCFullYear(), firstMonth.getUTCMonth() + offset, 1));
      monthKeys.push(date.toISOString().slice(0, 7));
    }

    const membersByMonth = new Map(memberRows.map((row) => [row.month, Number(row.total)]));
    const memberBaseline = await prisma.member.count({ where: { branchId, createdAt: { lt: firstMonth } } });
    let cumulativeMembers = memberBaseline;
    const months = monthKeys.map((month) => {
      const newMembers = membersByMonth.get(month) ?? 0;
      cumulativeMembers += newMembers;
      return { month, newMembers, cumulativeMembers, sessions: 0, present: 0, late: 0, absent: 0, excused: 0 };
    });

    if (req.user?.permissions.includes('attendance.view')) {
      const attendanceRows = await prisma.$queryRaw<Array<{
        month: string; sessions: bigint; present: bigint; late: bigint; absent: bigint; excused: bigint;
      }>>`
        SELECT to_char(date_trunc('month', s."serviceDate"), 'YYYY-MM') AS month,
               COUNT(DISTINCT s."id")::bigint AS sessions,
               COUNT(*) FILTER (WHERE r."status" = 'PRESENT')::bigint AS present,
               COUNT(*) FILTER (WHERE r."status" = 'LATE')::bigint AS late,
               COUNT(*) FILTER (WHERE r."status" = 'ABSENT')::bigint AS absent,
               COUNT(*) FILTER (WHERE r."status" = 'EXCUSED')::bigint AS excused
        FROM "AttendanceSession" s
        LEFT JOIN "AttendanceRecord" r ON r."sessionId" = s."id"
        WHERE s."branchId" = ${branchId}
          AND s."serviceDate" >= ${firstMonth}
          AND s."serviceDate" < ${nextMonth}
        GROUP BY 1
        ORDER BY 1
      `;
      const attendanceByMonth = new Map(attendanceRows.map((row) => [row.month, row]));
      for (const item of months) {
        const row = attendanceByMonth.get(item.month);
        if (!row) continue;
        item.sessions = Number(row.sessions);
        item.present = Number(row.present);
        item.late = Number(row.late);
        item.absent = Number(row.absent);
        item.excused = Number(row.excused);
      }
    }

    return res.json({
      success: true,
      data: {
        range: { from: firstMonth.toISOString().slice(0, 10), to: new Date(nextMonth.getTime() - 1).toISOString().slice(0, 10) },
        months,
        attendanceIncluded: Boolean(req.user?.permissions.includes('attendance.view')),
      },
    });
  } catch (error) {
    console.error('Dashboard trends failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to retrieve dashboard trends' } });
  }
});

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
