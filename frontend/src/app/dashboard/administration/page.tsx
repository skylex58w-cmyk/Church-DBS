"use client";
import { UserManagement } from "@/components/user-management";
import { RolePermissionManagement } from "@/components/role-permission-management";
import { GlobalRolePermissionManagement } from "@/components/global-role-permission-management";
import { BranchManagement } from "@/components/branch-management";
import { useDashboardWorkspace } from "@/components/dashboard-workspace";

export default function AdministrationPage() {
  const { accessToken, activeBranchId, currentUser, loading } = useDashboardWorkspace();
  const globalPermissions = new Set(
    currentUser?.roleAssignments
      .filter((assignment) => assignment.branchId === null)
      .flatMap((assignment) => assignment.permissions) ?? [],
  );
  const branchPermissions = new Set(
    currentUser?.roleAssignments
      .filter((assignment) => assignment.branchId === null || assignment.branchId === Number(activeBranchId))
      .flatMap((assignment) => assignment.permissions) ?? [],
  );

  // Account CRUD is governed by users.manage; role assignment has its own roles.manage gate.
  // Keep the user screen available to account administrators who cannot delegate roles.
  const canManageUsers = branchPermissions.has("users.manage");
  const canManageBranchRoles = branchPermissions.has("roles.manage");
  const canManageGlobalRoles = globalPermissions.has("roles.manage");
  const canManageBranches = globalPermissions.has("branches.manage");

  return (
    <section className="mt-7">
      <h1 className="text-2xl font-semibold">Administration</h1>
      <p className="mt-1 text-sm text-slate-500">
        Manage accounts, role permissions and branch records. The API independently enforces authorization and branch scope.
      </p>
      {loading ? (
        <p className="mt-5 text-sm text-slate-500">Loading account and branch context…</p>
      ) : (
        <>
          {activeBranchId && canManageUsers && (
            <UserManagement branchId={activeBranchId} accessToken={accessToken} />
          )}
          {activeBranchId && canManageBranchRoles && (
            <RolePermissionManagement branchId={activeBranchId} accessToken={accessToken} />
          )}
          {canManageGlobalRoles && (
            <GlobalRolePermissionManagement accessToken={accessToken} />
          )}
          {canManageBranches && <BranchManagement accessToken={accessToken} />}
          {!canManageUsers && !canManageBranchRoles && !canManageGlobalRoles && !canManageBranches && (
            <p className="mt-5 text-sm text-slate-500">
              Your current role assignments do not include administration permissions at this scope.
            </p>
          )}
        </>
      )}
    </section>
  );
}
