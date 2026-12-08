import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FinanceManagement } from "@/components/finance-management";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiRequest: mocks.apiRequest }));

const summary = {
  currency: "NGN" as const,
  approvedIncomeAmount: "12500.50",
  approvedExpenseAmount: "0.00",
  netApprovedAmount: "12500.50",
  pendingAmount: "2500.00",
  approvedIncomeCount: 1,
  approvedExpenseCount: 0,
  pendingCount: 1,
  rejectedCount: 0,
  transactionCount: 2,
};

function transaction(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    type: "INCOME" as const,
    category: "Tithes",
    amount: "12500.50",
    currency: "NGN",
    description: null,
    reference: "FIN-7",
    transactionDate: "2026-11-30T00:00:00.000Z",
    status: "PENDING" as "PENDING" | "APPROVED" | "REJECTED",
    rejectionReason: null,
    recordedBy: { id: 2, fullName: "Branch Recorder", email: "recorder@example.test" },
    approvedBy: null,
    approvedAt: null,
    ...overrides,
  };
}

let rows: ReturnType<typeof transaction>[];

describe("FinanceManagement", () => {
  beforeEach(() => {
    rows = [];
    mocks.apiRequest.mockReset();
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; headers?: Record<string, string>; body?: string }) => {
      if (path === "/finance" && (!options?.method || options.method === "GET")) return rows;
      if (path === "/finance/summary") return summary;
      if (path === "/finance" && options?.method === "POST") {
        const body = JSON.parse(options.body || "{}");
        const created = transaction({
          id: 7,
          type: body.type,
          category: body.category,
          amount: body.amount,
          reference: body.reference,
          transactionDate: `${body.transactionDate}T00:00:00.000Z`,
          recordedBy: { id: 2, fullName: "Branch Recorder", email: "recorder@example.test" },
        });
        rows = [created, ...rows];
        return created;
      }
      if (path.endsWith("/decision") && options?.method === "POST") {
        const id = Number(path.split("/")[2]);
        const body = JSON.parse(options.body || "{}");
        rows = rows.map((row) => row.id === id ? transaction({
          ...row,
          status: body.decision === "APPROVE" ? "APPROVED" : "REJECTED",
          rejectionReason: body.decision === "REJECT" ? body.reason : null,
          approvedBy: { id: 1, fullName: "Approver", email: "approver@example.test" },
          approvedAt: "2026-12-01T00:00:00.000Z",
        }) : row);
        return rows.find((row) => row.id === id);
      }
      throw new Error(`Unexpected API request: ${path}`);
    });
  });

  it("records a transaction through the branch-scoped API and refreshes the list", async () => {
    render(<FinanceManagement branchId="8" accessToken="access-token" />);

    fireEvent.change(screen.getByLabelText("Transaction type"), { target: { value: "INCOME" } });
    fireEvent.change(screen.getByLabelText(/Category/), { target: { value: "Tithes" } });
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: "12500.50" } });
    fireEvent.change(screen.getByLabelText(/Transaction date/), { target: { value: "2026-11-30" } });
    fireEvent.change(screen.getByLabelText("Reference"), { target: { value: "FIN-7" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit for approval" }));

    await screen.findByText("Tithes");
    expect(mocks.apiRequest).toHaveBeenCalledWith("/finance", expect.objectContaining({
      method: "POST",
      headers: { "X-Branch-Id": "8" },
      body: JSON.stringify({
        type: "INCOME",
        category: "Tithes",
        amount: "12500.50",
        description: null,
        reference: "FIN-7",
        transactionDate: "2026-11-30",
        currency: "NGN",
      }),
    }), "access-token");
    expect(await screen.findByRole("status")).toHaveTextContent("Transaction recorded and submitted for approval.");
  });

  it("submits an approval decision and updates the transaction state", async () => {
    rows = [transaction()];
    render(<FinanceManagement branchId="8" accessToken="access-token" />);

    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/finance/7/decision", {
      method: "POST",
      headers: { "X-Branch-Id": "8" },
      body: JSON.stringify({ decision: "APPROVE" }),
    }, "access-token"));
    expect(await screen.findByRole("status")).toHaveTextContent("Transaction approved.");
    expect(await screen.findByText("Decided by Approver")).toBeInTheDocument();
  });

  it("requires a rejection reason and sends the reason with the rejection decision", async () => {
    rows = [transaction()];
    render(<FinanceManagement branchId="8" accessToken="access-token" />);

    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a rejection reason of at least 3 characters.");
    expect(mocks.apiRequest).not.toHaveBeenCalledWith("/finance/7/decision", expect.anything(), expect.anything());

    fireEvent.change(screen.getByLabelText("Rejection reason for transaction 7"), {
      target: { value: "Receipt is incomplete" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/finance/7/decision", {
      method: "POST",
      headers: { "X-Branch-Id": "8" },
      body: JSON.stringify({ decision: "REJECT", reason: "Receipt is incomplete" }),
    }, "access-token"));
    expect(await screen.findByRole("status")).toHaveTextContent("Transaction rejected.");
    expect(await screen.findByText("Receipt is incomplete")).toBeInTheDocument();
  });
});
