"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { useDashboardWorkspace } from "@/components/dashboard-workspace";

type Summary = {
  members: { total: number; active: number; inactive: number; newThisMonth: number };
  attendance?: { sessionsThisMonth: number; latestService: null | {
    id: number; title: string; serviceDate: string; totalMarked: number;
    present: number; late: number; absent: number; excused: number;
  } };
};
type Trends = {
  range: { from: string; to: string };
  attendanceIncluded: boolean;
  months: Array<{ month: string; newMembers: number; cumulativeMembers: number; sessions: number; present: number; late: number; absent: number; excused: number }>;
};

export default function DashboardPage() {
  const { accessToken, activeBranchId, currentUser, loading, error } = useDashboardWorkspace();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [trends, setTrends] = useState<Trends | null>(null);
  const [requestError, setRequestError] = useState("");

  useEffect(() => {
    if (!accessToken || !activeBranchId) { setSummary(null); setTrends(null); return; }
    let active = true;
    setRequestError("");
    const headers = { "X-Branch-Id": activeBranchId };
    Promise.all([
      apiRequest<Summary>("/dashboard/summary", { method: "GET", headers }, accessToken),
      apiRequest<Trends>("/dashboard/trends", { method: "GET", headers }, accessToken),
    ]).then(([nextSummary, nextTrends]) => {
      if (active) { setSummary(nextSummary); setTrends(nextTrends); }
    }).catch((err: unknown) => {
      if (active) setRequestError(err instanceof Error ? err.message : "Dashboard data is unavailable.");
    });
    return () => { active = false; };
  }, [accessToken, activeBranchId]);

  return (
    <section className="mt-7">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-forest">Workspace</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Dashboard overview</h1>
      <p className="mt-2 text-sm text-slate-500">Branch-level membership and attendance information.</p>
      {currentUser && <p className="mt-4 text-sm text-slate-600">Signed in as <strong>{currentUser.fullName || currentUser.email}</strong>.</p>}
      {loading && <p className="mt-5 text-sm text-slate-500">Loading workspace…</p>}
      {error && <p role="alert" className="mt-4 text-sm text-amber-700">{error}</p>}
      {requestError && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{requestError}</p>}
      {summary && <>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Total members", value: summary.members.total },
            { label: "Active members", value: summary.members.active },
            { label: "Inactive members", value: summary.members.inactive },
            { label: "New members this month", value: summary.members.newThisMonth },
          ].map((item) => <article key={item.label} className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">{item.label}</p><p className="mt-2 text-3xl font-semibold tabular-nums">{item.value.toLocaleString()}</p>
          </article>)}
        </div>
        {summary.attendance && <article className="mt-4 rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">Attendance sessions this month</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{summary.attendance.sessionsThisMonth.toLocaleString()}</p>
          {summary.attendance.latestService && <p className="mt-2 text-sm text-slate-600">Latest service: {summary.attendance.latestService.title} · {summary.attendance.latestService.totalMarked} records saved</p>}
        </article>}
      </>}
      {trends && <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Six-month growth and attendance</h2>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm">
          <thead><tr className="border-b text-xs text-slate-500"><th className="px-3 py-2">Month</th><th className="px-3 py-2 text-right">New members</th><th className="px-3 py-2 text-right">Total members</th>{trends.attendanceIncluded && <><th className="px-3 py-2 text-right">Services</th><th className="px-3 py-2 text-right">Present</th><th className="px-3 py-2 text-right">Late</th><th className="px-3 py-2 text-right">Absent</th><th className="px-3 py-2 text-right">Excused</th></>}</tr></thead>
          <tbody>{trends.months.map((month) => <tr key={month.month} className="border-b border-slate-100 last:border-0">
            <td className="px-3 py-2">{new Date(month.month + "-01T00:00:00Z").toLocaleDateString(undefined, { month: "short", year: "numeric", timeZone: "UTC" })}</td>
            <td className="px-3 py-2 text-right tabular-nums">{month.newMembers}</td><td className="px-3 py-2 text-right tabular-nums">{month.cumulativeMembers}</td>
            {trends.attendanceIncluded && <><td className="px-3 py-2 text-right">{month.sessions}</td><td className="px-3 py-2 text-right">{month.present}</td><td className="px-3 py-2 text-right">{month.late}</td><td className="px-3 py-2 text-right">{month.absent}</td><td className="px-3 py-2 text-right">{month.excused}</td></>}
          </tr>)}</tbody>
        </table></div>
        <p className="mt-3 text-xs text-slate-500">Attendance totals count saved records only; unmarked members are not assumed absent.</p>
      </section>}
    </section>
  );
}
