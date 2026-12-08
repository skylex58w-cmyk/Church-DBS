"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

type Branch = { id: number; name: string; code: string | null; createdAt: string };

export function BranchManagement({ accessToken }: { accessToken: string }) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadBranches = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      // Global branch catalogue: intentionally omit X-Branch-Id.
      const data = await apiRequest<Branch[]>("/branches", { method: "GET" }, accessToken);
      setBranches(data);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load branches.");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { void loadBranches(); }, [loadBranches]);

  function beginEdit(branch: Branch) {
    setEditingId(branch.id);
    setName(branch.name);
    setCode(branch.code ?? "");
    setError("");
    setNotice("");
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setCode("");
  }

  async function saveBranch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = { name: name.trim(), code: code.trim() || null };
      if (editingId === null) {
        await apiRequest<Branch>("/branches", {
          method: "POST",
          body: JSON.stringify(payload),
        }, accessToken);
        setNotice("Branch created.");
      } else {
        await apiRequest<Branch>(`/branches/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        }, accessToken);
        setNotice("Branch details updated.");
      }
      resetForm();
      await loadBranches();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to save branch.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-forest">Global administration</p>
          <h2 className="mt-1 text-xl font-semibold">Branch management</h2>
          <p className="mt-1 text-sm text-slate-500">Create branches and update their names or codes. Branch records are retained because operational history may reference them.</p>
        </div>
        <button type="button" onClick={() => void loadBranches()} disabled={loading || saving} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-60">Refresh</button>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

      <form onSubmit={saveBranch} className="mt-5 grid gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-[1fr_1fr_auto_auto]">
        <label className="text-sm font-medium">
          Branch name
          <input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} disabled={saving} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" placeholder="e.g. Central Branch" />
        </label>
        <label className="text-sm font-medium">
          Branch code
          <input maxLength={80} value={code} onChange={(event) => setCode(event.target.value)} disabled={saving} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" placeholder="Optional" />
        </label>
        <div className="flex items-end">
          <button type="submit" disabled={saving || !name.trim()} className="w-full rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Saving…" : editingId === null ? "Create branch" : "Save changes"}</button>
        </div>
        {editingId !== null && <div className="flex items-end">
          <button type="button" onClick={resetForm} disabled={saving} className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium disabled:opacity-60">Cancel</button>
        </div>}
      </form>

      <div className="mt-6">
        <h3 className="font-semibold">Registered branches</h3>
        {loading ? <p className="mt-3 text-sm text-slate-500">Loading branches…</p> : branches.length === 0 ? (
          <p className="mt-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No branches have been registered.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {branches.map((branch) => <li key={branch.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div>
                <p className="text-sm font-medium">{branch.name}</p>
                <p className="mt-1 text-xs text-slate-500">{branch.code || "No branch code"} · Created {new Date(branch.createdAt).toLocaleDateString()}</p>
              </div>
              <button type="button" onClick={() => beginEdit(branch)} disabled={saving} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-50">Edit</button>
            </li>)}
          </ul>
        )}
      </div>
    </section>
  );
}
