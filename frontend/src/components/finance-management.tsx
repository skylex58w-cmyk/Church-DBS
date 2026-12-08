"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

type Transaction = {
  id: number;
  type: "INCOME" | "EXPENSE";
  category: string;
  amount: string | number;
  currency: string;
  description: string | null;
  reference: string | null;
  transactionDate: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  rejectionReason: string | null;
  recordedBy: { id: number; fullName: string | null; email: string };
  approvedBy: { id: number; fullName: string | null; email: string } | null;
  approvedAt: string | null;
};

type FinanceSummary = {
  currency: "NGN";
  approvedIncomeAmount: string;
  approvedExpenseAmount: string;
  netApprovedAmount: string;
  pendingAmount: string;
  approvedIncomeCount: number;
  approvedExpenseCount: number;
  pendingCount: number;
  rejectedCount: number;
  transactionCount: number;
};

type FinanceReport = {
  from: string;
  to: string;
  currency: "NGN";
  approvedIncomeAmount: string;
  approvedExpenseAmount: string;
  netApprovedAmount: string;
  pendingAmount: string;
  approvedIncomeCount: number;
  approvedExpenseCount: number;
  pendingCount: number;
  rejectedCount: number;
  transactionCount: number;
  categories: Array<{ type: TransactionType; category: string; amount: string; count: number }>;
};

type TransactionType = Transaction["type"];
type TransactionStatus = Transaction["status"];

const money = (amount: string | number) => new Intl.NumberFormat("en-NG", {
  style: "currency", currency: "NGN", minimumFractionDigits: 2,
}).format(Number(amount));

export function FinanceManagement({ branchId, accessToken }: { branchId: string; accessToken: string }) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [reportFrom, setReportFrom] = useState(() => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  });
  const [reportTo, setReportTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [report, setReport] = useState<FinanceReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState("");
  const [type, setType] = useState<TransactionType>("INCOME");
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [transactionDate, setTransactionDate] = useState(new Date().toISOString().slice(0, 10));
  const [filterStatus, setFilterStatus] = useState("");
  const [filterType, setFilterType] = useState("");
  const [rejectionReasons, setRejectionReasons] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const headers = { "X-Branch-Id": branchId };
  const loadTransactions = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filterStatus) params.set("status", filterStatus);
      if (filterType) params.set("type", filterType);
      const suffix = params.size ? `?${params.toString()}` : "";
      const [rows, totals] = await Promise.all([
        apiRequest<Transaction[]>(`/finance${suffix}`, { method: "GET", headers }, accessToken),
        apiRequest<FinanceSummary>("/finance/summary", { method: "GET", headers }, accessToken),
      ]);
      setTransactions(rows);
      setSummary(totals);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load financial transactions.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, branchId, filterStatus, filterType]);

  useEffect(() => { void loadTransactions(); }, [loadTransactions]);

  async function loadReport() {
    if (!reportFrom || !reportTo || reportFrom > reportTo) {
      setReportError("Choose a valid date range where the start date is not after the end date.");
      return;
    }
    setReportLoading(true);
    setReportError("");
    try {
      const params = new URLSearchParams({ from: reportFrom, to: reportTo });
      const data = await apiRequest<FinanceReport>(`/finance/report?${params.toString()}`, {
        method: "GET", headers,
      }, accessToken);
      setReport(data);
    } catch (e) {
      setReport(null);
      setReportError(e instanceof Error ? e.message : "Unable to generate the financial report.");
    } finally {
      setReportLoading(false);
    }
  }

  function exportReportCsv() {
    if (!report) return;
    const safeCell = (value: string | number) => {
      let text = String(value);
      if (/^[\\s]*[=+@-]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const rows: Array<Array<string | number>> = [
      ["Church DBS financial report"],
      ["From", report.from],
      ["To", report.to],
      ["Currency", report.currency],
      [],
      ["Metric", "Amount", "Count"],
      ["Approved income", report.approvedIncomeAmount, report.approvedIncomeCount],
      ["Approved expenses", report.approvedExpenseAmount, report.approvedExpenseCount],
      ["Net approved balance", report.netApprovedAmount, ""],
      ["Pending amount", report.pendingAmount, report.pendingCount],
      ["Rejected transactions", "", report.rejectedCount],
      ["Total transactions", "", report.transactionCount],
      [],
      ["Type", "Category", "Approved amount", "Transaction count"],
      ...report.categories.map((item) => [item.type, item.category, item.amount, item.count]),
    ];
    const csv = rows.map((row) => row.map(safeCell).join(",")).join("\r\n");
    const blob = new Blob(["\\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `church-finance-report-${report.from}-to-${report.to}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function submitTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    try {
      await apiRequest<Transaction>("/finance", {
        method: "POST", headers,
        body: JSON.stringify({
          type, category: category.trim(), amount,
          description: description.trim() || null,
          reference: reference.trim() || null,
          transactionDate,
          currency: "NGN",
        }),
      }, accessToken);
      setCategory(""); setAmount(""); setDescription(""); setReference("");
      setNotice("Transaction recorded and submitted for approval.");
      await loadTransactions();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to record transaction.");
    } finally { setSaving(false); }
  }

  async function decide(id: number, decision: "APPROVE" | "REJECT") {
    const reason = rejectionReasons[id]?.trim() || "";
    if (decision === "REJECT" && reason.length < 3) {
      setError("Enter a rejection reason of at least 3 characters.");
      return;
    }
    setSaving(true); setError(""); setNotice("");
    try {
      await apiRequest<Transaction>(`/finance/${id}/decision`, {
        method: "POST", headers,
        body: JSON.stringify(decision === "REJECT" ? { decision, reason } : { decision }),
      }, accessToken);
      setNotice(decision === "APPROVE" ? "Transaction approved." : "Transaction rejected.");
      await loadTransactions();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to process transaction decision.");
    } finally { setSaving(false); }
  }

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-forest">Stewardship</p>
        <h2 className="mt-1 text-xl font-semibold">Finance management</h2>
        <p className="mt-1 text-sm text-slate-500">Record branch income and expenses, then track approval decisions.</p>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Approved income</p><p className="mt-1 text-xl font-semibold text-emerald-700">{summary ? money(summary.approvedIncomeAmount) : "—"}</p><p className="mt-1 text-xs text-slate-400">{summary?.approvedIncomeCount ?? 0} approved entries</p></div>
        <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Approved expenses</p><p className="mt-1 text-xl font-semibold text-slate-800">{summary ? money(summary.approvedExpenseAmount) : "—"}</p><p className="mt-1 text-xs text-slate-400">{summary?.approvedExpenseCount ?? 0} approved entries</p></div>
        <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Net approved balance</p><p className="mt-1 text-xl font-semibold">{summary ? money(summary.netApprovedAmount) : "—"}</p><p className="mt-1 text-xs text-slate-400">Approved income less expenses</p></div>
        <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Awaiting approval</p><p className="mt-1 text-xl font-semibold text-amber-700">{summary?.pendingCount ?? "—"}</p><p className="mt-1 text-xs text-slate-400">{summary ? money(summary.pendingAmount) : "Loading total…"}</p></div>
      </div>
      <p className="mt-2 text-xs text-slate-400">{summary ? `Database totals across all ${summary.transactionCount} transactions in this branch · ${summary.rejectedCount} rejected` : "Loading branch financial summary…"}</p>

      <section className="mt-6 rounded-xl border border-slate-200 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="font-semibold">Financial report</h3>
            <p className="mt-1 text-xs text-slate-500">Approved totals and category breakdown for a selected date range.</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-medium text-slate-600">From
              <input type="date" value={reportFrom} max={reportTo || undefined} onChange={(e) => setReportFrom(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">To
              <input type="date" value={reportTo} min={reportFrom || undefined} onChange={(e) => setReportTo(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm" />
            </label>
          </div>
          <button type="button" disabled={reportLoading} onClick={() => void loadReport()} className="rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{reportLoading ? "Generating…" : "Generate report"}</button>
        </div>
        {reportError && <p role="alert" className="mt-3 text-sm text-red-700">{reportError}</p>}
        {report && (
          <div className="mt-5">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Approved income</p><p className="mt-1 font-semibold text-emerald-700">{money(report.approvedIncomeAmount)}</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Approved expenses</p><p className="mt-1 font-semibold">{money(report.approvedExpenseAmount)}</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Net approved balance</p><p className="mt-1 font-semibold">{money(report.netApprovedAmount)}</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Pending approval</p><p className="mt-1 font-semibold">{money(report.pendingAmount)} · {report.pendingCount} entries</p></div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">{report.transactionCount} transactions · {report.rejectedCount} rejected · {report.categories.length} approved categories</p>
              <button type="button" onClick={exportReportCsv} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50">Export CSV</button>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead><tr className="border-b border-slate-200 text-xs text-slate-500"><th className="px-3 py-2">Type</th><th className="px-3 py-2">Category</th><th className="px-3 py-2 text-right">Approved amount</th><th className="px-3 py-2 text-right">Entries</th></tr></thead>
                <tbody>
                  {report.categories.map((item) => <tr key={item.type + item.category} className="border-b border-slate-100 last:border-0"><td className="px-3 py-2">{item.type === "INCOME" ? "Income" : "Expense"}</td><td className="px-3 py-2">{item.category}</td><td className="px-3 py-2 text-right tabular-nums">{money(item.amount)}</td><td className="px-3 py-2 text-right tabular-nums">{item.count}</td></tr>)}
                  {report.categories.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-500">No approved transactions in this period.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <form onSubmit={submitTransaction} className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <h3 className="font-semibold">Record a transaction</h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-medium">Transaction type
            <select value={type} onChange={(e) => setType(e.target.value as TransactionType)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2"><option value="INCOME">Income</option><option value="EXPENSE">Expense</option></select>
          </label>
          <label className="text-sm font-medium">Category *
            <input required maxLength={100} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Tithes, Offering, Utilities" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
          </label>
          <label className="text-sm font-medium">Amount (NGN) *
            <input required type="number" min="0.01" max="9999999999.99" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
          </label>
          <label className="text-sm font-medium">Transaction date *
            <input required type="date" value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
          </label>
          <label className="text-sm font-medium">Reference
            <input maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
          </label>
          <label className="text-sm font-medium">Description
            <input maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2" />
          </label>
        </div>
        <button disabled={saving} className="mt-4 rounded-lg bg-forest px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Saving…" : "Submit for approval"}</button>
      </form>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><h3 className="font-semibold">Transaction history</h3><p className="text-xs text-slate-500">Showing up to 200 records for this branch.</p></div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-medium text-slate-600">Status
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm"><option value="">All statuses</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option></select>
          </label>
          <label className="text-xs font-medium text-slate-600">Type
            <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm"><option value="">All types</option><option value="INCOME">Income</option><option value="EXPENSE">Expense</option></select>
          </label>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><th className="px-3 py-3">Date / Category</th><th className="px-3 py-3">Type</th><th className="px-3 py-3">Amount</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Approval</th></tr></thead>
          <tbody>
            {transactions.map((row) => <tr key={row.id} className="border-b border-slate-100 align-top">
              <td className="px-3 py-3"><p className="font-medium">{row.category}</p><p className="mt-1 text-xs text-slate-500">{new Date(row.transactionDate).toLocaleDateString()} · {row.reference || "No reference"}</p>{row.description && <p className="mt-1 text-xs text-slate-500">{row.description}</p>}</td>
              <td className="px-3 py-3">{row.type === "INCOME" ? "Income" : "Expense"}</td>
              <td className="px-3 py-3 font-medium tabular-nums">{money(row.amount)}</td>
              <td className="px-3 py-3"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium">{row.status}</span><p className="mt-2 text-xs text-slate-400">By {row.recordedBy.fullName || row.recordedBy.email}</p></td>
              <td className="px-3 py-3">
                {row.status === "PENDING" ? <div className="min-w-[190px] space-y-2">
                  <button type="button" disabled={saving} onClick={() => void decide(row.id, "APPROVE")} className="rounded-lg bg-forest px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">Approve</button>
                  <input aria-label={`Rejection reason for transaction ${row.id}`} value={rejectionReasons[row.id] || ""} onChange={(e) => setRejectionReasons((current) => ({ ...current, [row.id]: e.target.value }))} placeholder="Reason required to reject" className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
                  <button type="button" disabled={saving} onClick={() => void decide(row.id, "REJECT")} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-60">Reject</button>
                </div> : <div className="text-xs text-slate-500">{row.approvedBy ? `Decided by ${row.approvedBy.fullName || row.approvedBy.email}` : "—"}{row.rejectionReason && <p className="mt-1 text-red-600">{row.rejectionReason}</p>}</div>}
              </td>
            </tr>)}
            {!loading && transactions.length === 0 && <tr><td colSpan={5} className="px-3 py-10 text-center text-slate-500">No transactions match these filters.</td></tr>}
            {loading && transactions.length === 0 && <tr><td colSpan={5} className="px-3 py-10 text-center text-slate-500">Loading transactions…</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
