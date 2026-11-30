import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AttendanceManagement } from "@/components/attendance-management";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiRequest: mocks.apiRequest }));

const members = [
  { id: 11, firstName: "Ada", lastName: "James", middleName: null, membershipStatus: "ACTIVE" },
  { id: 12, firstName: "Tunde", lastName: "Bala", middleName: null, membershipStatus: "INACTIVE" },
];
const sessions = [{ id: 4, title: "Sunday Service", serviceDate: "2026-11-29T00:00:00.000Z", serviceType: "Sunday Service", _count: { records: 1 } }];
const detail = {
  ...sessions[0],
  records: [{ id: 90, memberId: 11, status: "PRESENT", member: { firstName: "Ada", lastName: "James", middleName: null } }],
};
const report = {
  from: "2026-11-01",
  to: "2026-11-30",
  totalSessions: 2,
  totalMarked: 3,
  statusCounts: { PRESENT: 2, ABSENT: 0, LATE: 1, EXCUSED: 0 },
  sessions: [{
    id: 4,
    title: "Sunday Service",
    serviceDate: "2026-11-29T00:00:00.000Z",
    serviceType: "Sunday Service",
    markedCount: 2,
    statusCounts: { PRESENT: 1, ABSENT: 0, LATE: 1, EXCUSED: 0 },
  }],
};

describe("AttendanceManagement", () => {
  beforeEach(() => {
    mocks.apiRequest.mockReset();
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/members") return members;
      if (path === "/attendance") return sessions;
      if (path === "/attendance/4") return detail;
      if (path.startsWith("/attendance/report?")) return report;
      throw new Error(`Unexpected API request: ${path}`);
    });
  });

  it("loads only active members and scopes requests to the selected branch", async () => {
    render(<AttendanceManagement branchId="8" accessToken="access-token" />);

    expect(await screen.findByText("Ada James")).toBeInTheDocument();
    expect(screen.queryByText("Tunde Bala")).not.toBeInTheDocument();
    expect(mocks.apiRequest).toHaveBeenCalledWith("/members", {
      method: "GET", headers: { "X-Branch-Id": "8" },
    }, "access-token");
    expect(mocks.apiRequest).toHaveBeenCalledWith("/attendance", {
      method: "GET", headers: { "X-Branch-Id": "8" },
    }, "access-token");
    const statusSelect = await screen.findByLabelText("Attendance status for Ada James");
    await waitFor(() => expect(statusSelect).toHaveValue("PRESENT"));
  });

  it("generates and displays a branch-scoped date-range report", async () => {
    render(<AttendanceManagement branchId="8" accessToken="access-token" />);

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-30" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate report" }));

    expect(await screen.findByText("Marked records")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(mocks.apiRequest).toHaveBeenCalledWith("/attendance/report?from=2026-11-01&to=2026-11-30", {
      method: "GET", headers: { "X-Branch-Id": "8" },
    }, "access-token");
    expect(screen.getAllByText("Sunday Service").length).toBeGreaterThanOrEqual(2);
  });

  it("rejects a reversed report date range without making a report request", async () => {
    render(<AttendanceManagement branchId="8" accessToken="access-token" />);

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-30" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate report" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a valid date range");
    await waitFor(() => expect(mocks.apiRequest).not.toHaveBeenCalledWith(
      expect.stringContaining("/attendance/report?"),
      expect.anything(),
      expect.anything(),
    ));
  });
});
