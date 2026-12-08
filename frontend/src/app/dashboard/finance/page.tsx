"use client";
import { FinanceManagement } from "@/components/finance-management";
import { useDashboardWorkspace } from "@/components/dashboard-workspace";
export default function FinancePage() {
  const { accessToken, activeBranchId, loading } = useDashboardWorkspace();
  return <section className="mt-7"><h1 className="text-2xl font-semibold">Finance</h1><p className="mt-1 text-sm text-slate-500">Record income and expenditure, review transactions and manage approvals.</p>{loading ? <p className="mt-5 text-sm text-slate-500">Loading branch context…</p> : activeBranchId ? <FinanceManagement branchId={activeBranchId} accessToken={accessToken} /> : <p className="mt-5 text-sm text-slate-500">Select an available branch to manage finance.</p>}</section>;
}
