"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "@/lib/api";

type Permission = { id: number; name: string; description: string | null };
type RolePermission = {
  id: number;
  permissionId: number;
  branchId: number | null;
  permission: Permission;
  branch: { id: number; name: string; code: string | null } | null;
};
type ManagedRole = {
  id: number;
  name: string;
  description: string | null;
  assignable: boolean;
  rolePermission: RolePermission[];
};

export function RolePermissionManagement({ branchId, accessToken }: { branchId: string; accessToken: string }) {
  const headers = { "X-Branch-Id": branchId };
  const [roles, setRoles] = useState<ManagedRole[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [selectedPermissionId, setSelectedPermissionId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [roleData, permissionData] = await Promise.all([
        apiRequest<ManagedRole[]>("/admin/roles", { method: "GET", headers }, accessToken),
        apiRequest<Permission[]>("/admin/permissions", { method: "GET", headers }, accessToken),
      ]);
      setRoles(roleData);
      setPermissions(permissionData);
      setSelectedRoleId((current) => current && roleData.some((role) => String(role.id) === current)
        ? current
        : (roleData[0] ? String(roleData[0].id) : ""));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load role permissions.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, branchId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedRole = roles.find((role) => String(role.id) === selectedRoleId) ?? null;
  const branchGrants = useMemo(
    () => selectedRole?.rolePermission.filter((grant) => grant.branchId === Number(branchId)) ?? [],
    [selectedRole, branchId],
  );
  const globalGrants = useMemo(
    () => selectedRole?.rolePermission.filter((grant) => grant.branchId === null) ?? [],
    [selectedRole],
  );
  const availablePermissions = permissions.filter(
    (permission) => !branchGrants.some((grant) => grant.permissionId === permission.id),
  );

  async function grantPermission() {
    if (!selectedRole || !selectedPermissionId) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await apiRequest<RolePermission>(`/admin/roles/${selectedRole.id}/permissions`, {
        method: "POST",
        headers,
        body: JSON.stringify({ permissionId: Number(selectedPermissionId), branchId: Number(branchId) }),
      }, accessToken);
      setSelectedPermissionId("");
      setNotice("Permission granted to the role in the selected branch.");
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to grant permission.");
    } finally {
      setSaving(false);
    }
  }

  async function revokePermission(grant: RolePermission) {
    if (!selectedRole) return;
    if (!window.confirm(`Revoke "${grant.permission.name}" from "${selectedRole.name}" in this branch?`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await apiRequest<{ revoked: boolean }>(
        `/admin/roles/${selectedRole.id}/permissions/${grant.permissionId}?branchId=${encodeURIComponent(branchId)}`,
        { method: "DELETE", headers },
        accessToken,
      );
      setNotice(`Permission "${grant.permission.name}" revoked from the selected branch.`);
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to revoke permission.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-forest">Administration</p>
          <h2 className="mt-1 text-xl font-semibold">Role permissions</h2>
          <p className="mt-1 text-sm text-slate-500">Grant or revoke permissions for roles in the selected branch. The API checks delegation authority and branch scope.</p>
        </div>
        <button type="button" onClick={() => void loadData()} disabled={loading || saving} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-60">
          Refresh
        </button>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

      {loading ? <p className="mt-5 text-sm text-slate-500">Loading roles and permissions…</p> : roles.length === 0 ? (
        <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No roles are available at this scope.</p>
      ) : (
        <>
          <label className="mt-5 block max-w-xl text-sm font-medium">
            Role
            <select aria-label="Role" value={selectedRoleId} onChange={(event) => setSelectedRoleId(event.target.value)} disabled={saving} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2">
              {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
            </select>
          </label>

          {selectedRole && (
            <>
              <div className="mt-5 rounded-xl bg-slate-50 p-4">
                <h3 className="font-semibold">Grant a branch permission</h3>
                <p className="mt-1 text-xs text-slate-500">Only permissions already held by the administrator can be delegated. The server enforces this rule.</p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <select value={selectedPermissionId} onChange={(event) => setSelectedPermissionId(event.target.value)} disabled={saving || availablePermissions.length === 0} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                    <option value="">Select a permission</option>
                    {availablePermissions.map((permission) => <option key={permission.id} value={permission.id}>{permission.name}</option>)}
                  </select>
                  <button type="button" onClick={() => void grantPermission()} disabled={saving || !selectedPermissionId} className="rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                    {saving ? "Saving…" : "Grant permission"}
                  </button>
                </div>
                {availablePermissions.length === 0 && <p className="mt-2 text-xs text-slate-500">All catalogued permissions are already granted to this role in the selected branch.</p>}
              </div>

              <div className="mt-6">
                <h3 className="font-semibold">Permissions in selected branch</h3>
                {branchGrants.length === 0 ? (
                  <p className="mt-2 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No branch-specific permissions are assigned to this role.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {branchGrants.map((grant) => (
                      <li key={grant.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                        <div>
                          <p className="text-sm font-medium">{grant.permission.name}</p>
                          {grant.permission.description && <p className="mt-1 text-xs text-slate-500">{grant.permission.description}</p>}
                        </div>
                        <button type="button" onClick={() => void revokePermission(grant)} disabled={saving} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50">Revoke</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="mt-6">
                <h3 className="font-semibold">Global permissions</h3>
                <p className="mt-1 text-xs text-slate-500">Global grants are displayed for context and are not changed from this branch workspace.</p>
                {globalGrants.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">No global permissions are assigned to this role.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {globalGrants.map((grant) => (
                      <li key={grant.id} className="p-3">
                        <p className="text-sm font-medium">{grant.permission.name}</p>
                        {grant.permission.description && <p className="mt-1 text-xs text-slate-500">{grant.permission.description}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
