import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemberManagement } from "@/components/member-management";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiRequest: mocks.apiRequest, API_BASE_URL: "http://localhost:4000" }));

const member = {
  id: 21,
  firstName: "Ada",
  lastName: "James",
  middleName: null,
  phone: "08000000000",
  email: "ada@example.org",
  gender: "FEMALE",
  dateOfBirth: null,
  address: null,
  maritalStatus: null,
  membershipStatus: "ACTIVE",
  joinedAt: "2026-01-01T00:00:00.000Z",
};
const memberReport = {
  total: 1,
  byStatus: { ACTIVE: 1, INACTIVE: 0, TRANSFERRED: 0, DECEASED: 0 },
  joinedThisMonth: 0,
  generatedAt: "2026-11-30T00:00:00.000Z",
};
const attendanceHistory = {
  totalRecords: 0,
  statusCounts: { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 },
  records: [],
  pagination: { page: 1, pageSize: 10, totalRecords: 0, totalPages: 0 },
};

describe("MemberManagement", () => {
  beforeEach(() => {
    mocks.apiRequest.mockReset();
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === "/members" && options?.method === "GET") return [member];
      if (path === "/auth/me") return { roleAssignments: [{ branchId: 5 }] };
      if (path === "/members/report") return memberReport;
      if (path.startsWith("/members/transfers/report")) return {
        outgoing: 0, incoming: 0, total: 0, records: [],
        pagination: { page: 1, pageSize: 25, totalRecords: 0, totalPages: 0 },
        generatedAt: "2026-11-30T00:00:00.000Z",
      };
      if (path === "/members/21") return member;
      if (path === "/members/21/transfers") return [];
      if (path === "/members/21/status-history") return [];
      if (path === "/members/21/attendance?page=1&pageSize=10") return attendanceHistory;
      if (path === "/members/21/status" && options?.method === "POST") {
        return { member: { ...member, membershipStatus: "INACTIVE" } };
      }
      throw new Error(`Unexpected API request: ${path}`);
    });
  });

  it("updates a member's status through the audited status endpoint", async () => {
    render(<MemberManagement branchId="5" accessToken="access-token" />);

    expect(await screen.findByText("Ada James")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(await screen.findByRole("heading", { name: "Member profile" })).toBeInTheDocument();
    expect(await screen.findByText("Attendance history")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Reason (optional)"), {
      target: { value: "Moved to another service schedule" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Mark inactive" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/members/21/status", {
      method: "POST",
      headers: { "X-Branch-Id": "5", "Content-Type": "application/json" },
      body: JSON.stringify({ status: "INACTIVE", reason: "Moved to another service schedule" }),
    }, "access-token"));
    expect(await screen.findByRole("status")).toHaveTextContent("Membership status changed to Inactive");
    expect(mocks.apiRequest).toHaveBeenCalledWith("/members/21/status-history", {
      method: "GET", headers: { "X-Branch-Id": "5" },
    }, "access-token");
  });
});
