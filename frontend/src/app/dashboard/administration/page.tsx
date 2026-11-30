"use client";
import { UserManagement } from "@/components/user-management";
import { RolePermissionManagement } from "@/components/role-permission-management";
import { GlobalRolePermissionManagement } from "@/components/global-role-permission-management";
import { BranchManagement } from "@/components/branch-management";
import { useDashboardWorkspace } from "@/components/dashboard-workspace";
export default function AdministrationPage() {
  const { accessToken, activeBranchId, currentUser, loading } = useDashboardWorkspace();
  const hasGlobalAssignment = Boolean(currentUser?.roleAssignments.some((assignment) => assignment.branchId === null));
  return <section className="mt-7"><h1 className="text-2xl font-semibold">Administration</h1><p className="mt-1 text-sm text-slate-500">Manage accounts, role permissions and branch records. Each API operation independently enforces authorization.</p>
    {loading ? <p className="mt-5 text-sm text-slate-500">Loading account and branch context…</p> : <>
      {activeBranchId && <><UserManagement branchId={activeBranchId} accessToken={accessToken} /><RolePermissionManagement branchId={activeBranchId} accessToken={accessToken} /></>}
      {hasGlobalAssignment && <><GlobalRolePermissionManagement accessToken={accessToken} /><BranchManagement accessToken={accessToken} /></>}
      {!activeBranchId && !hasGlobalAssignment && <p className="mt-5 text-sm text-slate-500">No administrative scope is available for this account.</p>}
    </>}
  </section>;
}
