import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdministrationPage from "@/app/dashboard/administration/page";

const workspace = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("@/components/dashboard-workspace", () => ({
  useDashboardWorkspace: () => workspace.state,
}));
vi.mock("@/components/user-management", () => ({
  UserManagement: () => <div data-testid="user-management" />,
}));
vi.mock("@/components/role-permission-management", () => ({
  RolePermissionManagement: () => <div data-testid="branch-role-management" />,
}));
vi.mock("@/components/global-role-permission-management", () => ({
  GlobalRolePermissionManagement: () => <div data-testid="global-role-management" />,
}));
vi.mock("@/components/branch-management", () => ({
  BranchManagement: () => <div data-testid="branch-management" />,
}));

describe("AdministrationPage permission visibility", () => {
  beforeEach(() => {
    workspace.state = {
      accessToken: "access-token",
      activeBranchId: "8",
      loading: false,
      currentUser: {
        roleAssignments: [{
          branchId: 8,
          permissions: ["users.manage", "roles.manage"],
        }],
      },
    };
  });

  it("shows branch modules only when the active branch permissions allow them", () => {
    render(<AdministrationPage />);
    expect(screen.getByTestId("user-management")).toBeInTheDocument();
    expect(screen.getByTestId("branch-role-management")).toBeInTheDocument();
    expect(screen.queryByTestId("global-role-management")).not.toBeInTheDocument();
    expect(screen.queryByTestId("branch-management")).not.toBeInTheDocument();
  });

  it("shows user account management when users.manage is granted without roles.manage", () => {
    workspace.state = {
      ...workspace.state,
      currentUser: { roleAssignments: [{ branchId: 8, permissions: ["users.manage"] }] },
    };
    render(<AdministrationPage />);
    expect(screen.getByTestId("user-management")).toBeInTheDocument();
    expect(screen.queryByTestId("branch-role-management")).not.toBeInTheDocument();
    expect(screen.queryByTestId("global-role-management")).not.toBeInTheDocument();
  });

  it("does not infer global administration access from merely having a global role", () => {
    workspace.state = {
      ...workspace.state,
      currentUser: { roleAssignments: [{ branchId: null, permissions: ["attendance.view"] }] },
    };
    render(<AdministrationPage />);
    expect(screen.queryByTestId("global-role-management")).not.toBeInTheDocument();
    expect(screen.queryByTestId("branch-management")).not.toBeInTheDocument();
    expect(screen.getByText(/do not include administration permissions/i)).toBeInTheDocument();
  });

  it("shows global modules only when global-scope permissions are present", () => {
    workspace.state = {
      ...workspace.state,
      currentUser: {
        roleAssignments: [{ branchId: null, permissions: ["roles.manage", "branches.manage"] }],
      },
    };
    render(<AdministrationPage />);
    expect(screen.getByTestId("global-role-management")).toBeInTheDocument();
    expect(screen.getByTestId("branch-management")).toBeInTheDocument();
    expect(screen.queryByTestId("user-management")).not.toBeInTheDocument();
  });
});
