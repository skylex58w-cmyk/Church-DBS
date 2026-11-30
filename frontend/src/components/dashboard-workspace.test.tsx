import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardWorkspaceLayout } from "@/components/dashboard-workspace";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  apiRequest: vi.fn(),
  usePathname: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("@/components/auth-provider", () => ({
  useAuth: mocks.useAuth,
}));
vi.mock("@/lib/api", () => ({
  apiRequest: mocks.apiRequest,
}));
vi.mock("next/navigation", () => ({
  usePathname: mocks.usePathname,
  useRouter: () => ({ replace: mocks.replace }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) =>
    <a href={href} {...props}>{children}</a>,
}));

const branches = [
  { id: 1, name: "Rafin Zurfi", code: "RZ", createdAt: "2026-01-01T00:00:00.000Z" },
  { id: 2, name: "Gospel Centre", code: "GC", createdAt: "2026-01-02T00:00:00.000Z" },
];
const user = {
  id: 7,
  email: "admin@example.org",
  fullName: "Branch Administrator",
  roleAssignments: [
    { branchId: 1, branch: { id: 1, name: "Rafin Zurfi", code: "RZ" }, role: { id: 1, name: "Admin", description: null } },
    { branchId: 2, branch: { id: 2, name: "Gospel Centre", code: "GC" }, role: { id: 1, name: "Admin", description: null } },
  ],
};

describe("DashboardWorkspaceLayout", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    mocks.useAuth.mockReturnValue({ accessToken: "test-access-token", isLoading: false, isAuthenticated: true, logout: vi.fn() });
    mocks.usePathname.mockReturnValue("/dashboard/members");
    mocks.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return user;
      if (path === "/branches") return branches;
      throw new Error(`Unexpected API request: ${path}`);
    });
  });

  it("loads the account's branches and restores its previously selected branch", async () => {
    window.sessionStorage.setItem("church-dbs:active-branch:7", "2");
    render(<DashboardWorkspaceLayout><p>Module content</p></DashboardWorkspaceLayout>);

    const selector = await screen.findByLabelText("Active branch");
    await waitFor(() => expect(selector).toHaveValue("2"));
    expect(screen.getByRole("option", { name: "Gospel Centre (GC)" })).toBeInTheDocument();
    expect(mocks.apiRequest).toHaveBeenCalledWith("/auth/me", { method: "GET" }, "test-access-token");
    expect(mocks.apiRequest).toHaveBeenCalledWith("/branches", { method: "GET" }, "test-access-token");
  });

  it("persists a branch change for the signed-in account", async () => {
    render(<DashboardWorkspaceLayout><p>Module content</p></DashboardWorkspaceLayout>);
    const selector = await screen.findByLabelText("Active branch");
    await waitFor(() => expect(selector).toHaveValue("1"));

    fireEvent.change(selector, { target: { value: "2" } });

    await waitFor(() => {
      expect(selector).toHaveValue("2");
      expect(window.sessionStorage.getItem("church-dbs:active-branch:7")).toBe("2");
    });
  });

  it("renders module navigation and marks the current route", async () => {
    render(<DashboardWorkspaceLayout><p>Module content</p></DashboardWorkspaceLayout>);

    const nav = screen.getByRole("navigation", { name: "Dashboard modules" });
    expect(nav).toHaveAttribute("aria-label", "Dashboard modules");
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: "Members" })).toHaveAttribute("href", "/dashboard/members");
    expect(screen.getByRole("link", { name: "Attendance" })).toHaveAttribute("href", "/dashboard/attendance");
    expect(screen.getByRole("link", { name: "Finance" })).toHaveAttribute("href", "/dashboard/finance");
    expect(screen.getByRole("link", { name: "Administration" })).toHaveAttribute("href", "/dashboard/administration");
    expect(screen.getByRole("link", { name: "Members" })).toHaveAttribute("aria-current", "page");
    expect(await screen.findByText("Module content")).toBeInTheDocument();
  });
});
