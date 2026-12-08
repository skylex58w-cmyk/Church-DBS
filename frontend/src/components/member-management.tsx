"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { API_BASE_URL, apiRequest } from "@/lib/api";

type Member = {
  id: number;
  firstName: string;
  lastName: string;
  middleName: string | null;
  phone: string | null;
  email: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  address: string | null;
  maritalStatus: string | null;
  membershipStatus: "ACTIVE" | "INACTIVE" | "TRANSFERRED" | "DECEASED";
  joinedAt: string | null;
};

type Branch = { id: number; name: string; code: string | null };
type TransferHistory = { id: number; sourceMemberId: number; destinationMemberId: number; reason: string | null; transferredAt: string; sourceBranch: { id: number; name: string }; destinationBranch: { id: number; name: string }; transferredBy: { id: number; fullName: string | null; email: string } };
type TransferResult = { kind: "SUCCESS"; transfer: TransferHistory; destinationMember: Member };
type TransferReportRecord = { id: number; sourceMemberId: number; destinationMemberId: number; reason: string | null; transferredAt: string; sourceBranch: { id: number; name: string }; destinationBranch: { id: number; name: string }; transferredBy: { id: number; fullName: string | null; email: string }; sourceMember: { firstName: string; lastName: string }; destinationMember: { firstName: string; lastName: string } };
type TransferReport = { outgoing: number; incoming: number; total: number; records: TransferReportRecord[]; pagination: { page: number; pageSize: number; totalRecords: number; totalPages: number }; generatedAt: string };
type StatusChange = { id: number; previousStatus: string; newStatus: string; reason: string | null; changedAt: string; changedBy: { id: number; fullName: string | null; email: string } };
type MemberAttendance = { totalRecords: number; statusCounts: Record<"PRESENT" | "ABSENT" | "LATE" | "EXCUSED", number>; records: Array<{ id: number; status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED"; markedAt: string; session: { id: number; title: string; serviceDate: string; serviceType: string | null } }>; pagination: { page: number; pageSize: number; totalRecords: number; totalPages: number } };

type MemberReport = {
  total: number;
  byStatus: Record<Member["membershipStatus"], number>;
  joinedThisMonth: number;
  generatedAt: string;
};

type MemberForm = {
  firstName: string;
  lastName: string;
  middleName: string;
  phone: string;
  email: string;
  gender: string;
  dateOfBirth: string;
  address: string;
  maritalStatus: string;
  membershipStatus: Member["membershipStatus"];
  joinedAt: string;
};

const emptyForm: MemberForm = {
  firstName: "", lastName: "", middleName: "", phone: "", email: "",
  gender: "", dateOfBirth: "", address: "", maritalStatus: "",
  membershipStatus: "ACTIVE", joinedAt: "",
};

const statusLabel: Record<Member["membershipStatus"], string> = {
  ACTIVE: "Active", INACTIVE: "Inactive", TRANSFERRED: "Transferred", DECEASED: "Deceased",
};

export function MemberManagement({ branchId, accessToken }: { branchId: string; accessToken: string }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [report, setReport] = useState<MemberReport | null>(null);
  const [transferReport, setTransferReport] = useState<TransferReport | null>(null);
  const [transferReportPage, setTransferReportPage] = useState(1);
  const [transferReportLoading, setTransferReportLoading] = useState(false);
  const [transferReportError, setTransferReportError] = useState("");
  const [transferReportExporting, setTransferReportExporting] = useState(false);
  const [transferBranches, setTransferBranches] = useState<Branch[]>([]);
  const [transferMemberId, setTransferMemberId] = useState<number | null>(null);
  const [destinationBranchId, setDestinationBranchId] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [transferHistory, setTransferHistory] = useState<TransferHistory[]>([]);
  const [statusHistory, setStatusHistory] = useState<StatusChange[]>([]);
  const [attendanceHistory, setAttendanceHistory] = useState<MemberAttendance | null>(null);
  const [attendanceHistoryLoading, setAttendanceHistoryLoading] = useState(false);
  const [statusReason, setStatusReason] = useState("");
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [profile, setProfile] = useState<Member | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<MemberForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const branchHeaders = { "X-Branch-Id": branchId };

  const loadMembers = useCallback(async (term: string) => {
    setLoading(true);
    setError("");
    try {
      const query = term.trim() ? `?search=${encodeURIComponent(term.trim())}` : "";
      const data = await apiRequest<Member[]>(`/members${query}`, {
        method: "GET", headers: branchHeaders,
      }, accessToken);
      setMembers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load members.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, branchId]);

  useEffect(() => {
    void loadMembers(search);
  }, [loadMembers, search]);

  useEffect(() => {
    let cancelled = false;
    setTransferBranches([]);
    type BranchAccess = { roleAssignments: Array<{ branchId: number | null }> };
    async function loadTransferBranches() {
      try {
        const current = await apiRequest<BranchAccess>("/auth/me", { method: "GET" }, accessToken);
        const assigned = Array.from(new Set(current.roleAssignments.map((item) => item.branchId)));
        if (assigned.includes(null)) {
          const all = await apiRequest<Branch[]>("/branches", { method: "GET" }, accessToken);
          if (!cancelled) setTransferBranches(all);
          return;
        }
        const scoped = await Promise.allSettled(assigned.filter((id): id is number => id !== null).map((id) =>
          apiRequest<Branch[]>("/branches", { method: "GET", headers: { "X-Branch-Id": String(id) } }, accessToken),
        ));
        const visible = scoped.flatMap((result) => result.status === "fulfilled" ? result.value : []);
        if (!cancelled) setTransferBranches(Array.from(new Map(visible.map((item) => [item.id, item])).values()));
      } catch {
        if (!cancelled) setTransferBranches([]);
      }
    }
    void loadTransferBranches();
    async function loadReport() {
      setReport(null);
      setProfile(null);
      setTransferHistory([]);
      setAttendanceHistory(null);
      setTransferReport(null);
      setTransferReportError("");
      setTransferReportLoading(true);
      try {
        const data = await apiRequest<MemberReport>("/members/report", {
          method: "GET", headers: branchHeaders,
        }, accessToken);
        if (!cancelled) setReport(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load membership report.");
      }
    }
    void loadReport();
    return () => { cancelled = true; };
  }, [accessToken, branchId]);

  useEffect(() => {
    let cancelled = false;
    setTransferReportLoading(true);
    setTransferReportError("");
    apiRequest<TransferReport>(`/members/transfers/report?page=${transferReportPage}&pageSize=25`, {
      method: "GET", headers: branchHeaders,
    }, accessToken).then((data) => {
      if (!cancelled) setTransferReport(data);
    }).catch((err) => {
      if (!cancelled) setTransferReportError(err instanceof Error ? err.message : "Unable to load branch transfer report.");
    }).finally(() => {
      if (!cancelled) setTransferReportLoading(false);
    });
    return () => { cancelled = true; };
  }, [accessToken, branchId, transferReportPage]);

  useEffect(() => {
    setTransferReportPage(1);
  }, [branchId]);

  async function viewProfile(memberId: number) {
    setProfileLoading(true);
    setProfile(null);
    setError("");
    try {
      const data = await apiRequest<Member>(`/members/${memberId}`, {
        method: "GET", headers: branchHeaders,
      }, accessToken);
      setProfile(data);
      const [history, changes, attendance] = await Promise.all([
        apiRequest<TransferHistory[]>(`/members/${memberId}/transfers`, { method: "GET", headers: branchHeaders }, accessToken),
        apiRequest<StatusChange[]>(`/members/${memberId}/status-history`, { method: "GET", headers: branchHeaders }, accessToken),
        apiRequest<MemberAttendance>(`/members/${memberId}/attendance?page=1&pageSize=10`, { method: "GET", headers: branchHeaders }, accessToken),
      ]);
      setTransferHistory(history);
      setStatusHistory(changes);
      setAttendanceHistory(attendance);
      setStatusReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load member profile.");
    } finally {
      setProfileLoading(false);
    }
  }


  async function loadAttendanceHistory(memberId: number, page: number) {
    setAttendanceHistoryLoading(true);
    setError("");
    try {
      const data = await apiRequest<MemberAttendance>(`/members/${memberId}/attendance?page=${page}&pageSize=10`, {
        method: "GET", headers: branchHeaders,
      }, accessToken);
      setAttendanceHistory(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load attendance history.");
    } finally {
      setAttendanceHistoryLoading(false);
    }
  }

  async function submitStatusChange(status: "ACTIVE" | "INACTIVE" | "DECEASED") {
    if (!profile) return;
    setStatusUpdating(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ member: Member }>(`/members/${profile.id}/status`, {
        method: "POST",
        headers: { ...branchHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ status, reason: statusReason.trim() || null }),
      }, accessToken);
      setProfile(result.member);
      setStatusReason("");
      setNotice(`Membership status changed to ${statusLabel[status]}.`);
      await loadMembers(search);
      const [changes, refreshedReport] = await Promise.all([
        apiRequest<StatusChange[]>(`/members/${profile.id}/status-history`, { method: "GET", headers: branchHeaders }, accessToken),
        apiRequest<MemberReport>("/members/report", { method: "GET", headers: branchHeaders }, accessToken),
      ]);
      setStatusHistory(changes);
      setReport(refreshedReport);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update membership status.");
    } finally {
      setStatusUpdating(false);
    }
  }

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setNotice("");
    setShowForm(true);
  }

  function startEdit(member: Member) {
    setEditingId(member.id);
    setForm({
      firstName: member.firstName,
      lastName: member.lastName,
      middleName: member.middleName || "",
      phone: member.phone || "",
      email: member.email || "",
      gender: member.gender || "",
      dateOfBirth: member.dateOfBirth ? member.dateOfBirth.slice(0, 10) : "",
      address: member.address || "",
      maritalStatus: member.maritalStatus || "",
      membershipStatus: member.membershipStatus,
      joinedAt: member.joinedAt ? member.joinedAt.slice(0, 10) : "",
    });
    setNotice("");
    setShowForm(true);
  }

  async function submitTransfer() {
    if (!transferMemberId || !destinationBranchId) return;
    setTransferring(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<TransferResult>(`/members/${transferMemberId}/transfer`, {
        method: "POST",
        headers: { ...branchHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ destinationBranchId: Number(destinationBranchId), reason: transferReason.trim() || null }),
      }, accessToken);
      setTransferMemberId(null);
      setDestinationBranchId("");
      setTransferReason("");
      setProfile(null);
      setTransferHistory([]);
      setNotice(`Member transferred successfully to ${result.transfer.destinationBranch.name}. New member record #${result.destinationMember.id}.`);
      await loadMembers(search);
      const [refreshedReport, refreshedTransfers] = await Promise.all([
        apiRequest<MemberReport>("/members/report", { method: "GET", headers: branchHeaders }, accessToken),
        apiRequest<TransferReport>("/members/transfers/report", { method: "GET", headers: branchHeaders }, accessToken),
      ]);
      setReport(refreshedReport);
      setTransferReport(refreshedTransfers);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to transfer member.");
    } finally {
      setTransferring(false);
    }
  }

  async function exportMembers() {
    setExporting(true);
    setError("");
    try {
      const data = await apiRequest<Member[]>("/members/export", {
        method: "GET", headers: branchHeaders,
      }, accessToken);
      const columns: (keyof Member)[] = [
        "id", "firstName", "middleName", "lastName", "phone", "email", "gender",
        "dateOfBirth", "address", "maritalStatus", "membershipStatus", "joinedAt",
      ];
      const csvCell = (value: unknown) => {
        const text = value == null ? "" : value instanceof Date ? value.toISOString() : String(value);
        return `"${text.replace(/"/g, '""')}"`;
      };
      const csv = [
        columns.join(","),
        ...data.map((member) => columns.map((column) => csvCell(member[column])).join(",")),
      ].join("\r\n");
      const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `church-members-${branchId}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice(`Exported ${data.length} member records.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to export members.");
    } finally {
      setExporting(false);
    }
  }

  async function submitMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const payload = {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      middleName: form.middleName.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      gender: form.gender || null,
      dateOfBirth: form.dateOfBirth || null,
      address: form.address.trim() || null,
      maritalStatus: form.maritalStatus || null,
      membershipStatus: editingId ? undefined : form.membershipStatus,
      joinedAt: form.joinedAt || null,
    };
    try {
      await apiRequest<Member>(editingId ? `/members/${editingId}` : "/members", {
        method: editingId ? "PATCH" : "POST",
        headers: branchHeaders,
        body: JSON.stringify(payload),
      }, accessToken);
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm);
      setNotice(editingId ? "Member details updated." : "Member registered successfully.");
      await loadMembers(search);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save member.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-forest">People</p>
          <h2 className="mt-1 text-xl font-semibold">Member directory</h2>
          <p className="mt-1 text-sm text-slate-500">Records are loaded and saved within the selected branch.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void exportMembers()} disabled={exporting}
            className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60">
            {exporting ? "Preparing CSV…" : "Export CSV"}
          </button>
          <button type="button" onClick={startCreate} className="rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#103b2c]">Add member</button>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {([
          ["Total members", report?.total],
          ["Active", report?.byStatus.ACTIVE],
          ["Inactive", report?.byStatus.INACTIVE],
          ["Transferred", report?.byStatus.TRANSFERRED],
          ["Deceased", report?.byStatus.DECEASED],
        ] as const).map(([label, value]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{value ?? "—"}</p>
          </div>
        ))}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2 lg:col-span-5">
          <p className="text-xs font-medium text-slate-500">New members this month</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">{report?.joinedThisMonth ?? "—"}</p>
        </div>
      </div>


      <section aria-labelledby="member-transfer-report-heading" className="mt-5 rounded-xl border border-slate-200 p-4">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h3 id="member-transfer-report-heading" className="font-semibold">Branch transfer report</h3>
            <p className="mt-1 text-xs text-slate-500">Transfers entering and leaving the selected branch.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={async () => {
              setTransferReportExporting(true);
              setTransferReportError("");
              try {
                const response = await fetch(`${API_BASE_URL}/members/transfers/report/export`, {
                  method: "GET",
                  headers: { ...branchHeaders, Authorization: `Bearer ${accessToken}` },
                  credentials: "include",
                  cache: "no-store",
                });
                if (!response.ok) {
                  const payload = await response.json().catch(() => null);
                  throw new Error(typeof payload?.error?.message === "string" ? payload.error.message : `Export failed (${response.status})`);
                }
                const blob = await response.blob();
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement("a");
                anchor.href = url;
                anchor.download = "branch-transfer-report.csv";
                document.body.appendChild(anchor);
                anchor.click();
                anchor.remove();
                URL.revokeObjectURL(url);
              } catch (err) {
                setTransferReportError(err instanceof Error ? err.message : "Unable to export transfer report.");
              } finally {
                setTransferReportExporting(false);
              }
            }} disabled={transferReportExporting} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-60">
              {transferReportExporting ? "Exporting…" : "Export CSV"}
            </button>
          <button type="button" onClick={async () => {
            setTransferReportLoading(true);
            setTransferReportError("");
            try {
              const data = await apiRequest<TransferReport>(`/members/transfers/report?page=${transferReportPage}&pageSize=25`, { method: "GET", headers: branchHeaders }, accessToken);
              setTransferReport(data);
            } catch (err) {
              setTransferReportError(err instanceof Error ? err.message : "Unable to refresh transfer report.");
            } finally {
              setTransferReportLoading(false);
            }
          }} disabled={transferReportLoading} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-60">
            {transferReportLoading ? "Refreshing…" : "Refresh transfers"}
          </button>
          </div>
        </div>
        {transferReportError && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{transferReportError}</p>}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {([["Outgoing", transferReport?.outgoing], ["Incoming", transferReport?.incoming], ["Total", transferReport?.total]] as const).map(([label, value]) => (
            <div key={label} className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-500">{label}</p>
              <p className="mt-1 text-xl font-semibold text-slate-900">{transferReportLoading && !transferReport ? "…" : value ?? "—"}</p>
            </div>
          ))}
        </div>
        {transferReport && transferReport.records.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead><tr className="text-xs uppercase tracking-wide text-slate-500"><th className="px-3 py-2 font-medium">Member</th><th className="px-3 py-2 font-medium">Direction</th><th className="px-3 py-2 font-medium">Other branch</th><th className="px-3 py-2 font-medium">Transferred</th><th className="px-3 py-2 font-medium">Recorded by</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {transferReport.records.map((item) => {
                  const outgoing = item.sourceBranch.id === Number(branchId);
                  return (
                    <tr key={item.id}>
                      <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-900">{outgoing ? item.sourceMember.firstName : item.destinationMember.firstName} {outgoing ? item.sourceMember.lastName : item.destinationMember.lastName}</td>
                      <td className="whitespace-nowrap px-3 py-3"><span className={outgoing ? "rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800" : "rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800"}>{outgoing ? "Outgoing" : "Incoming"}</span></td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-600">{outgoing ? item.destinationBranch.name : item.sourceBranch.name}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-600">{new Date(item.transferredAt).toLocaleDateString()}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-600">{item.transferredBy.fullName || item.transferredBy.email}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <p className="text-xs text-slate-500">
                {transferReport.pagination.totalRecords === 0 ? "No records" : `Showing ${(transferReport.pagination.page - 1) * transferReport.pagination.pageSize + 1}–${Math.min(transferReport.pagination.page * transferReport.pagination.pageSize, transferReport.pagination.totalRecords)} of ${transferReport.pagination.totalRecords} transfers`}
              </p>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setTransferReportPage((page) => Math.max(1, page - 1))} disabled={transferReportLoading || transferReport.pagination.page <= 1} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold disabled:opacity-40">Previous</button>
                <span className="text-xs text-slate-600">Page {transferReport.pagination.page} of {Math.max(1, transferReport.pagination.totalPages)}</span>
                <button type="button" onClick={() => setTransferReportPage((page) => Math.min(transferReport.pagination.totalPages, page + 1))} disabled={transferReportLoading || transferReport.pagination.page >= transferReport.pagination.totalPages} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold disabled:opacity-40">Next</button>
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">Report generated {new Date(transferReport.generatedAt).toLocaleString()}.</p>
          </div>
        ) : transferReport && <p className="mt-4 text-sm text-slate-500">No branch transfers have been recorded.</p>}
      </section>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <label className="sr-only" htmlFor="member-search">Search members</label>
        <input id="member-search" value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name, phone or email"
          className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-forest sm:max-w-md" />
        <button type="button" onClick={() => void loadMembers(search)} disabled={loading}
          className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium hover:bg-slate-50 disabled:opacity-60">
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      {showForm && (
        <form onSubmit={submitMember} className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">{editingId ? "Edit member" : "Register a member"}</h3>
            <button type="button" onClick={() => setShowForm(false)} className="text-sm text-slate-500 hover:text-slate-800">Cancel</button>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm font-medium">First name *
              <input required maxLength={100} value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
            </label>
            <label className="text-sm font-medium">Last name *
              <input required maxLength={100} value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
            </label>
            <label className="text-sm font-medium">Middle name
              <input maxLength={100} value={form.middleName} onChange={(e) => setForm({ ...form, middleName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
            </label>
            <label className="text-sm font-medium">Phone
              <input maxLength={40} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
            </label>
            <label className="text-sm font-medium">Email
              <input type="email" maxLength={254} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
            </label>
            <label className="text-sm font-medium">Gender
              <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2">
                <option value="">Not specified</option><option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option>
              </select>
            </label>
            <label className="text-sm font-medium">Date of birth
              <input type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
            </label>
            <label className="text-sm font-medium">Marital status
              <select value={form.maritalStatus} onChange={(e) => setForm({ ...form, maritalStatus: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2">
                <option value="">Not specified</option><option value="SINGLE">Single</option><option value="MARRIED">Married</option><option value="WIDOWED">Widowed</option><option value="DIVORCED">Divorced</option>
              </select>
            </label>
            <label className="text-sm font-medium sm:col-span-2 lg:col-span-3">Address
              <textarea maxLength={500} rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
            </label>
            <label className="text-sm font-medium">Date joined
              <input type="date" value={form.joinedAt} onChange={(e) => setForm({ ...form, joinedAt: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
            </label>
            {!editingId && <label className="text-sm font-medium">Initial membership status
              <select value={form.membershipStatus} onChange={(e) => setForm({ ...form, membershipStatus: e.target.value as MemberForm["membershipStatus"] })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2">
                <option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="DECEASED">Deceased</option>
              </select>
            </label>}
          </div>
          <button disabled={saving} className="mt-5 rounded-lg bg-forest px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
            {saving ? "Saving…" : editingId ? "Save changes" : "Register member"}
          </button>
        </form>
      )}

      {(profileLoading || profile) && (
        <section aria-live="polite" className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold">Member profile</h3>
            <button type="button" onClick={() => setProfile(null)} className="text-sm text-slate-500 hover:text-slate-800">Close</button>
          </div>
          {profileLoading ? <p className="mt-3 text-sm text-slate-500">Loading profile…</p> : profile && (
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div><dt className="text-xs text-slate-500">Full name</dt><dd className="font-medium">{profile.firstName} {profile.middleName ? `${profile.middleName} ` : ""}{profile.lastName}</dd></div>
              <div><dt className="text-xs text-slate-500">Membership status</dt><dd>{statusLabel[profile.membershipStatus]}</dd></div>
              <div><dt className="text-xs text-slate-500">Phone</dt><dd>{profile.phone || "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">Email</dt><dd>{profile.email || "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">Gender</dt><dd>{profile.gender || "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">Date of birth</dt><dd>{profile.dateOfBirth ? profile.dateOfBirth.slice(0, 10) : "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">Marital status</dt><dd>{profile.maritalStatus || "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">Date joined</dt><dd>{profile.joinedAt ? profile.joinedAt.slice(0, 10) : "—"}</dd></div>
              <div className="sm:col-span-2 lg:col-span-3"><dt className="text-xs text-slate-500">Address</dt><dd>{profile.address || "—"}</dd></div>
            </dl>
          )}

          {profile && profile.membershipStatus !== "TRANSFERRED" && profile.membershipStatus !== "DECEASED" && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <h4 className="text-sm font-semibold">Update membership status</h4>
              <label className="mt-2 block text-xs font-medium text-slate-600">Reason (optional)
                <input maxLength={500} value={statusReason} onChange={(event) => setStatusReason(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" placeholder="Explain the status change" />
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                {profile.membershipStatus !== "ACTIVE" && <button type="button" disabled={statusUpdating} onClick={() => void submitStatusChange("ACTIVE")} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50">Mark active</button>}
                {profile.membershipStatus !== "INACTIVE" && <button type="button" disabled={statusUpdating} onClick={() => void submitStatusChange("INACTIVE")} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50">Mark inactive</button>}
                <button type="button" disabled={statusUpdating} onClick={() => void submitStatusChange("DECEASED")} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-50">Mark deceased</button>
              </div>
            </div>
          )}
          {profile && statusHistory.length > 0 && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <h4 className="text-sm font-semibold">Membership status history</h4>
              <ol className="mt-2 space-y-2 text-sm">
                {statusHistory.map((item) => (
                  <li key={item.id} className="rounded-lg bg-white p-3">
                    <p className="font-medium">{item.previousStatus} → {item.newStatus}</p>
                    <p className="mt-1 text-xs text-slate-500">{new Date(item.changedAt).toLocaleString()} · By {item.changedBy.fullName || item.changedBy.email}</p>
                    {item.reason && <p className="mt-1 text-xs text-slate-600">Reason: {item.reason}</p>}
                  </li>
                ))}
              </ol>
            </div>
          )}
          {profile && attendanceHistory && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">Attendance history</h4>
                <p className="text-xs text-slate-500">{attendanceHistory.totalRecords} recorded sessions</p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(["PRESENT", "ABSENT", "LATE", "EXCUSED"] as const).map((status) => (
                  <div key={status} className="rounded-lg bg-white p-2">
                    <p className="text-xs text-slate-500">{status.charAt(0) + status.slice(1).toLowerCase()}</p>
                    <p className="text-lg font-semibold">{attendanceHistory.statusCounts[status]}</p>
                  </div>
                ))}
              </div>
              {attendanceHistory.records.length > 0 ? (
                <ol className="mt-3 space-y-2 text-sm">
                  {attendanceHistory.records.map((record) => (
                    <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-3">
                      <div>
                        <p className="font-medium">{record.session.title}</p>
                        <p className="mt-1 text-xs text-slate-500">{new Date(record.session.serviceDate).toLocaleDateString()} {record.session.serviceType ? `· ${record.session.serviceType}` : ""}</p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium">{record.status.charAt(0) + record.status.slice(1).toLowerCase()}</span>
                    </li>
                  ))}
                </ol>
              ) : <p className="mt-3 text-sm text-slate-500">No attendance records have been saved for this member.</p>}
              {attendanceHistory.pagination.totalPages > 1 && (
                <div className="mt-3 flex items-center justify-between">
                  <p className="text-xs text-slate-500">Page {attendanceHistory.pagination.page} of {attendanceHistory.pagination.totalPages}</p>
                  <div className="flex gap-2">
                    <button type="button" disabled={attendanceHistoryLoading || attendanceHistory.pagination.page <= 1} onClick={() => void loadAttendanceHistory(profile.id, attendanceHistory.pagination.page - 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs disabled:opacity-40">Previous</button>
                    <button type="button" disabled={attendanceHistoryLoading || attendanceHistory.pagination.page >= attendanceHistory.pagination.totalPages} onClick={() => void loadAttendanceHistory(profile.id, attendanceHistory.pagination.page + 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs disabled:opacity-40">Next</button>
                  </div>
                </div>
              )}
            </div>
          )}

          {profile && transferHistory.length > 0 && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <h4 className="text-sm font-semibold">Branch transfer history</h4>
              <ol className="mt-2 space-y-2 text-sm">
                {transferHistory.map((item) => (
                  <li key={item.id} className="rounded-lg bg-white p-3">
                    <p className="font-medium">{item.sourceBranch.name} → {item.destinationBranch.name}</p>
                    <p className="mt-1 text-xs text-slate-500">{new Date(item.transferredAt).toLocaleString()} · By {item.transferredBy.fullName || item.transferredBy.email}</p>
                    {item.reason && <p className="mt-1 text-xs text-slate-600">Reason: {item.reason}</p>}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>
      )}

      {transferMemberId !== null && (
        <section className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h3 className="font-semibold">Transfer member #{transferMemberId}</h3>
          <p className="mt-1 text-xs text-slate-600">The source record and its attendance history remain in this branch. A linked active record is created in the destination branch.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Destination branch
              <select value={destinationBranchId} onChange={(event) => setDestinationBranchId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2">
                <option value="">Select destination</option>
                {transferBranches.filter((branch) => String(branch.id) !== branchId).map((branch) => <option key={branch.id} value={String(branch.id)}>{branch.name}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium">Transfer reason (optional)
              <input maxLength={500} value={transferReason} onChange={(event) => setTransferReason(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" placeholder="e.g. Relocation" />
            </label>
          </div>
          <div className="mt-4 flex gap-3">
            <button type="button" disabled={!destinationBranchId || transferring} onClick={() => void submitTransfer()} className="rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{transferring ? "Transferring…" : "Confirm transfer"}</button>
            <button type="button" disabled={transferring} onClick={() => setTransferMemberId(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
          </div>
        </section>
      )}

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <th className="px-3 py-3 font-semibold">Member</th><th className="px-3 py-3 font-semibold">Contact</th>
            <th className="px-3 py-3 font-semibold">Status</th><th className="px-3 py-3 text-right font-semibold">Actions</th>
          </tr></thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.id} className="border-b border-slate-100 last:border-0">
                <td className="px-3 py-3"><p className="font-medium">{member.firstName} {member.middleName ? member.middleName + " " : ""}{member.lastName}</p><p className="mt-1 text-xs text-slate-400">Member #{member.id}</p></td>
                <td className="px-3 py-3 text-slate-600">{member.phone || member.email || "—"}{member.phone && member.email ? <p className="mt-1 text-xs text-slate-400">{member.email}</p> : null}</td>
                <td className="px-3 py-3"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium">{statusLabel[member.membershipStatus]}</span></td>
                <td className="px-3 py-3 text-right"><div className="flex justify-end gap-3"><button type="button" onClick={() => void viewProfile(member.id)} className="font-medium text-slate-700 hover:underline">View</button>{member.membershipStatus !== "TRANSFERRED" && <button type="button" onClick={() => startEdit(member)} className="font-medium text-forest hover:underline">Edit</button>}{transferBranches.some((branch) => String(branch.id) !== branchId) && member.membershipStatus !== "TRANSFERRED" && member.membershipStatus !== "DECEASED" && <button type="button" onClick={() => { setTransferMemberId(member.id); setDestinationBranchId(""); setTransferReason(""); }} className="font-medium text-amber-700 hover:underline">Transfer</button>}</div></td>
              </tr>
            ))}
            {!loading && members.length === 0 && <tr><td colSpan={4} className="px-3 py-10 text-center text-slate-500">No members found in this branch.</td></tr>}
            {loading && members.length === 0 && <tr><td colSpan={4} className="px-3 py-10 text-center text-slate-500">Loading members…</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-400">The directory shows up to 200 matching records. CSV export includes all members in the selected branch.</p>
    </section>
  );
}
