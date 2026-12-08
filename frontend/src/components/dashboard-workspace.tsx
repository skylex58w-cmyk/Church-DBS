"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { ProtectedRoute } from "@/components/protected-route";
import { useAuth } from "@/components/auth-provider";
import { apiRequest } from "@/lib/api";

type Branch = { id: number; name: string; code: string | null; createdAt: string };
type CurrentUser = {
  id: number;
  email: string;
  fullName: string | null;
  roleAssignments: Array<{
    branchId: number | null;
    branch: { id: number; name: string; code: string | null } | null;
    role: { id: number; name: string; description: string | null };
    permissions: string[];
  }>;
};
type WorkspaceValue = {
  accessToken: string;
  currentUser: CurrentUser | null;
  branches: Branch[];
  activeBranchId: string;
  setActiveBranchId: (id: string) => void;
  loading: boolean;
  error: string;
};
const WorkspaceContext = createContext<WorkspaceValue | null>(null);

export function useDashboardWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useDashboardWorkspace must be used inside DashboardWorkspaceProvider");
  return value;
}

function WorkspaceState({ children }: { children: React.ReactNode }) {
  const { accessToken } = useAuth();
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeBranchId, setActiveBranchId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    setLoading(true);
    setError("");
    async function loadWorkspace() {
      try {
        const user = await apiRequest<CurrentUser>("/auth/me", { method: "GET" }, accessToken);
        if (!active) return;
        setCurrentUser(user);
        try {
          const all = await apiRequest<Branch[]>("/branches", { method: "GET" }, accessToken);
          if (all.length) {
            if (active) setBranches(all);
            return;
          }
          // An empty global catalogue response may indicate branch-scoped visibility;
          // continue and resolve branches from the account's explicit assignments.
        } catch {
          // Branch-scoped accounts are resolved against each assigned branch below.
        }
        const ids = Array.from(new Set(user.roleAssignments
          .map((assignment) => assignment.branchId)
          .filter((id): id is number => id !== null)));
        const results = await Promise.allSettled(ids.map((id) =>
          apiRequest<Branch[]>("/branches", {
            method: "GET",
            headers: { "X-Branch-Id": String(id) },
          }, accessToken)));
        const visible = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
        const unique = Array.from(new Map(visible.map((item) => [item.id, item])).values());
        if (active) {
          setBranches(unique);
          if (!unique.length && ids.length) setError("No assigned branch is currently available to this account.");
        }
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : "Unable to load workspace.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadWorkspace();
    return () => { active = false; };
  }, [accessToken]);

  useEffect(() => {
    if (!branches.length) {
      setActiveBranchId("");
      return;
    }
    const storageKey = currentUser ? `church-dbs:active-branch:${currentUser.id}` : null;
    const saved = storageKey ? window.sessionStorage.getItem(storageKey) : null;
    setActiveBranchId((current) => {
      if (current && branches.some((branch) => String(branch.id) === current)) return current;
      if (saved && branches.some((branch) => String(branch.id) === saved)) return saved;
      return String(branches[0].id);
    });
  }, [branches, currentUser]);

  useEffect(() => {
    if (!currentUser || !activeBranchId || !branches.some((branch) => String(branch.id) === activeBranchId)) return;
    window.sessionStorage.setItem(`church-dbs:active-branch:${currentUser.id}`, activeBranchId);
  }, [currentUser, activeBranchId, branches]);

  const value = useMemo(() => ({
    accessToken: accessToken || "",
    currentUser,
    branches,
    activeBranchId,
    setActiveBranchId,
    loading,
    error,
  }), [accessToken, currentUser, branches, activeBranchId, loading, error]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

const navigation = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/members", label: "Members" },
  { href: "/dashboard/attendance", label: "Attendance" },
  { href: "/dashboard/finance", label: "Finance" },
  { href: "/dashboard/administration", label: "Administration" },
];

function WorkspaceFrame({ children }: { children: React.ReactNode }) {
  const { logout } = useAuth();
  const { branches, activeBranchId, setActiveBranchId, loading, error } = useDashboardWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      router.replace("/login");
    }
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link href="/dashboard" className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-forest font-bold text-white">C</span>
            <span><span className="block text-sm font-bold tracking-wide">CHURCH DBS</span><span className="block text-xs text-slate-500">Management workspace</span></span>
          </Link>
          <button disabled={signingOut} onClick={() => void signOut()} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-60">
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-5 py-7 sm:px-8">
        <nav aria-label="Dashboard modules" className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2">
          {navigation.map((item) => {
            const selected = item.href === "/dashboard" ? pathname === item.href : pathname.startsWith(item.href);
            return <Link key={item.href} href={item.href} aria-current={selected ? "page" : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition ${selected ? "bg-forest text-white" : "text-slate-600 hover:bg-slate-100"}`}>
              {item.label}
            </Link>;
          })}
        </nav>
        <section className="mt-5 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><label htmlFor="workspace-branch" className="block text-sm font-semibold">Active branch</label><p className="mt-1 text-xs text-slate-500">The selected branch is shared across all dashboard modules.</p></div>
          {branches.length > 0 ? <select id="workspace-branch" value={activeBranchId} onChange={(event) => setActiveBranchId(event.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:max-w-sm">
            {branches.map((branch) => <option key={branch.id} value={String(branch.id)}>{branch.name}{branch.code ? ` (${branch.code})` : ""}</option>)}
          </select> : <p className="text-sm text-slate-500">{loading ? "Loading available branches…" : error || "No branch is available."}</p>}
        </section>
        {error && <p role="status" className="mt-3 text-sm text-amber-700">{error}</p>}
        {children}
      </div>
    </main>
  );
}

export function DashboardWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <ProtectedRoute><WorkspaceState><WorkspaceFrame>{children}</WorkspaceFrame></WorkspaceState></ProtectedRoute>;
}
