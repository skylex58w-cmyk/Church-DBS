"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

type RoleAssignment = {
  id: number;
  roleId: number;
  branchId: number | null;
  role: { id: number; name: string; description: string | null };
  branch: { id: number; name: string; code: string | null } | null;
};

type ManagedUser = {
  id: number;
  email: string;
  isActive: boolean;
  disabledAt: string | null;
  createdAt: string;
  roles: RoleAssignment[];
};

type AvailableRole = {
  id: number;
  name: string;
  description: string | null;
  assignable: boolean;
};

export function UserManagement({ branchId, accessToken }: { branchId: string; accessToken: string }) {
  const headers = { "X-Branch-Id": branchId };
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [roles, setRoles] = useState<AvailableRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleSelections, setRoleSelections] = useState<Record<number, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [userResult, roleResult] = await Promise.allSettled([
        apiRequest<ManagedUser[]>("/users", { method: "GET", headers }, accessToken),
        apiRequest<AvailableRole[]>("/admin/roles", { method: "GET", headers }, accessToken),
      ]);
      if (userResult.status === "rejected") throw userResult.reason;
      setUsers(userResult.value);
      if (roleResult.status === "fulfilled") {
        setRoles(roleResult.value);
      } else {
        setRoles([]);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load user administration.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, branchId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const created = await apiRequest<{ id: number; email: string }>("/users", {
        method: "POST",
        headers,
        body: JSON.stringify({ email: email.trim(), password }),
      }, accessToken);
      setEmail("");
      setPassword("");
      setNotice(`Account created for ${created.email}. Assign a role below to grant branch access.`);
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to create account.");
    } finally {
      setSaving(false);
    }
  }

  async function assignRole(userId: number) {
    const selectedRole = roleSelections[userId];
    if (!selectedRole) {
      setError("Select a role before assigning it.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await apiRequest<RoleAssignment>(`/users/${userId}/roles`, {
        method: "POST",
        headers,
        body: JSON.stringify({ roleId: Number(selectedRole), branchId: Number(branchId) }),
      }, accessToken);
      setRoleSelections((current) => ({ ...current, [userId]: "" }));
      setNotice("Role assigned to the selected branch.");
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to assign role.");
    } finally {
      setSaving(false);
    }
  }

  async function changeAccountStatus(user: ManagedUser) {
    const nextActive = !user.isActive;
    if (!window.confirm(nextActive
      ? `Reactivate ${user.email}? They will be able to sign in again.`
      : `Suspend ${user.email}? This revokes active refresh sessions and blocks protected API requests.`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await apiRequest<{ id: number; isActive: boolean }>(`/users/${user.id}/status`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ isActive: nextActive }),
      }, accessToken);
      setNotice(nextActive ? "Account reactivated." : "Account suspended and refresh sessions revoked.");
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to change account status.");
    } finally {
      setSaving(false);
    }
  }

  async function resetAccountPassword(user: ManagedUser) {
    const nextPassword = window.prompt('Enter a new temporary password for ' + user.email + ' (12–128 characters):');
    if (nextPassword === null) return;
    if (nextPassword.length < 12 || nextPassword.length > 128) {
      setError('The temporary password must contain 12–128 characters.');
      return;
    }
    if (!window.confirm('Reset ' + user.email + '\'s password and revoke all active refresh sessions?')) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest<{ id: number; email: string; sessionsRevoked: boolean }>('/users/' + user.id + '/password', {
        method: 'PATCH', headers, body: JSON.stringify({ password: nextPassword }),
      }, accessToken);
      setNotice('Password reset for ' + user.email + '. Share the temporary password separately and securely; all refresh sessions were revoked.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to reset account password.');
    } finally { setSaving(false); }
  }

  async function revokeRole(userId: number, roleId: number) {
    if (!window.confirm("Revoke this role assignment for the selected branch?")) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await apiRequest<{ revoked: number }>(
        `/users/${userId}/roles/${roleId}?branchId=${encodeURIComponent(branchId)}`,
        { method: "DELETE", headers },
        accessToken,
      );
      setNotice("Branch role assignment revoked.");
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to revoke role.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-forest">Administration</p>
          <h2 className="mt-1 text-xl font-semibold">User and role management</h2>
          <p className="mt-1 text-sm text-slate-500">Create accounts and manage their role assignments for the selected branch.</p>
        </div>
        <button type="button" onClick={() => void loadData()} disabled={loading || saving} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-60">
          Refresh
        </button>
      </div>

      <form onSubmit={createUser} className="mt-5 grid gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-[1fr_1fr_auto]">
        <label className="text-sm font-medium">
          Email address
          <input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" placeholder="user@example.com" />
        </label>
        <label className="text-sm font-medium">
          Temporary password
          <input type="password" required minLength={12} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" placeholder="At least 12 characters" />
        </label>
        <div className="flex items-end">
          <button type="submit" disabled={saving} className="w-full rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
            {saving ? "Saving…" : "Create account"}
          </button>
        </div>
      </form>

      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

      <div className="mt-6">
        <h3 className="font-semibold">Accounts visible in this branch</h3>
        {!roles.length && <p className="mt-2 text-xs text-slate-500">Role assignment controls are unavailable to this account. The API requires the separate roles.manage permission.</p>}
        {loading ? <p className="mt-3 text-sm text-slate-500">Loading accounts and roles…</p> : users.length === 0 ? (
          <p className="mt-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No accounts are assigned to this branch yet.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {users.map((user) => {
              const branchAssignments = user.roles.filter((assignment) => assignment.branchId === Number(branchId));
              const globalAssignments = user.roles.filter((assignment) => assignment.branchId === null);
              const assignedRoleIds = new Set(user.roles.map((assignment) => assignment.roleId));
              const assignableRoles = roles.filter((role) => role.assignable && !assignedRoleIds.has(role.id));
              return (
                <article key={user.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{user.email}</p>
                      <p className="mt-1 text-xs text-slate-500">Account #{user.id} · Created {new Date(user.createdAt).toLocaleDateString()}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs ${user.isActive ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                      {user.isActive ? "Active account" : "Suspended"}
                    </span>
                    <button type="button" disabled={saving} onClick={() => void resetAccountPassword(user)} className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-800 disabled:opacity-60">
                      Reset password
                    </button>
                    <button type="button" disabled={saving} onClick={() => void changeAccountStatus(user)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-60">
                      {user.isActive ? "Suspend account" : "Reactivate account"}
                    </button>

                  </div>

                  <div className="mt-3 space-y-2">
                    {branchAssignments.map((assignment) => (
                      <div key={assignment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                        <span><strong>{assignment.role.name}</strong>{assignment.role.description ? <span className="ml-2 text-xs text-slate-500">{assignment.role.description}</span> : null}</span>
                        {roles.length > 0 && <button type="button" disabled={saving} onClick={() => void revokeRole(user.id, assignment.roleId)} className="text-xs font-semibold text-red-700 disabled:opacity-60">Revoke</button>}
                      </div>
                    ))}
                    {globalAssignments.map((assignment) => (
                      <div key={assignment.id} className="rounded-lg bg-blue-50 px-3 py-2 text-sm">
                        <strong>{assignment.role.name}</strong> <span className="text-xs text-slate-600">Global assignment · managed at global scope</span>
                      </div>
                    ))}
                    {!branchAssignments.length && !globalAssignments.length && <p className="text-sm text-slate-500">This account has no role assignments yet.</p>}
                  </div>

                  {roles.length > 0 && <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <select aria-label={`Role to assign to ${user.email}`} value={roleSelections[user.id] || ""} onChange={(event) => setRoleSelections((current) => ({ ...current, [user.id]: event.target.value }))} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                      <option value="">Select a role to assign</option>
                      {assignableRoles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                    </select>
                    <button type="button" disabled={saving || !roleSelections[user.id]} onClick={() => void assignRole(user.id)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50">Assign role</button>
                  </div>}
                </article>
              );
            })}
          </div>
        )}
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-500">Only accounts assigned to this branch or accounts with no role assignments are listed to branch administrators. Global assignments are visible but cannot be revoked from this branch workspace. The API enforces permissions and branch scope on every operation.</p>
    </section>
  );
}
