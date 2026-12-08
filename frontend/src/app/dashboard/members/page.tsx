"use client";
import { MemberManagement } from "@/components/member-management";
import { useDashboardWorkspace } from "@/components/dashboard-workspace";
export default function MembersPage() {
  const { accessToken, activeBranchId, loading } = useDashboardWorkspace();
  return <section className="mt-7"><h1 className="text-2xl font-semibold">Members</h1><p className="mt-1 text-sm text-slate-500">Member records, transfers, status history and attendance history.</p>{loading ? <p className="mt-5 text-sm text-slate-500">Loading branch context…</p> : activeBranchId ? <MemberManagement branchId={activeBranchId} accessToken={accessToken} /> : <p className="mt-5 text-sm text-slate-500">Select an available branch to manage members.</p>}</section>;
}
