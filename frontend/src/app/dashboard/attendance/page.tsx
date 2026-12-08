"use client";
import { AttendanceManagement } from "@/components/attendance-management";
import { useDashboardWorkspace } from "@/components/dashboard-workspace";
export default function AttendancePage() {
  const { accessToken, activeBranchId, loading } = useDashboardWorkspace();
  return <section className="mt-7"><h1 className="text-2xl font-semibold">Attendance</h1><p className="mt-1 text-sm text-slate-500">Manage service sessions, record attendance and generate reports.</p>{loading ? <p className="mt-5 text-sm text-slate-500">Loading branch context…</p> : activeBranchId ? <AttendanceManagement branchId={activeBranchId} accessToken={accessToken} /> : <p className="mt-5 text-sm text-slate-500">Select an available branch to manage attendance.</p>}</section>;
}
