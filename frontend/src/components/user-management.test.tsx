import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserManagement } from "@/components/user-management";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiRequest: mocks.apiRequest }));

const role = { id: 4, name: "Attendance Clerk", description: "Manage attendance", assignable: true };
const user = {
  id: 12,
  email: "clerk@example.test",
  createdAt: "2026-11-30T00:00:00.000Z",
  roles: [] as Array<{ id: number; roleId: number; branchId: number | null; role: { id: number; name: string; description: string | null }; branch: null }>,
};

describe("UserManagement", () => {
  beforeEach(() => {
    mocks.apiRequest.mockReset();
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string; headers?: Record<string, string>; body?: string }) => {
      if (path === "/users" && (!options?.method || options.method === "GET")) return [user];
      if (path === "/admin/roles") return [role];
      if (path === "/users" && options?.method === "POST") {
        const body = JSON.parse(options.body || "{}");
        return { id: 13, email: body.email };
      }
      if (path === "/users/12/roles" && options?.method === "POST") {
        return { id: 30, roleId: 4, branchId: 8, role, branch: { id: 8, name: "Rafin Zurfi", code: "RZ" } };
      }
      if (path === "/users/12/roles/4?branchId=8" && options?.method === "DELETE") return { revoked: 1 };
      throw new Error(`Unexpected API request: ${path}`);
    });
  });

  it("creates an account through the branch-scoped users API", async () => {
    render(<UserManagement branchId="8" accessToken="access-token" />);
    fireEvent.change(await screen.findByLabelText("Email address"), { target: { value: "newuser@example.test" } });
    fireEvent.change(screen.getByLabelText("Temporary password"), { target: { value: "a-secure-temporary-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/users", expect.objectContaining({
      method: "POST",
      headers: { "X-Branch-Id": "8" },
      body: JSON.stringify({ email: "newuser@example.test", password: "a-secure-temporary-password" }),
    }), "access-token"));
    expect(await screen.findByRole("status")).toHaveTextContent("Account created for newuser@example.test.");
  });

  it("assigns a role to the selected branch and reloads the account list", async () => {
    render(<UserManagement branchId="8" accessToken="access-token" />);
    fireEvent.change(await screen.findByRole("combobox", { name: "Role to assign to clerk@example.test" }), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Assign role" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/users/12/roles", {
      method: "POST",
      headers: { "X-Branch-Id": "8" },
      body: JSON.stringify({ roleId: 4, branchId: 8 }),
    }, "access-token"));
    expect(await screen.findByRole("status")).toHaveTextContent("Role assigned to the selected branch.");
  });

  it("revokes only the branch role assignment after confirmation", async () => {
    const assignedUser = {
      ...user,
      roles: [{ id: 30, roleId: 4, branchId: 8, role: { id: 4, name: "Attendance Clerk", description: "Manage attendance" }, branch: { id: 8, name: "Rafin Zurfi", code: "RZ" } }],
    };
    mocks.apiRequest.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === "/users" && (!options?.method || options.method === "GET")) return [assignedUser];
      if (path === "/admin/roles") return [role];
      if (path === "/users/12/roles/4?branchId=8" && options?.method === "DELETE") return { revoked: 1 };
      throw new Error(`Unexpected API request: ${path}`);
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<UserManagement branchId="8" accessToken="access-token" />);
    fireEvent.click(await screen.findByRole("button", { name: "Revoke" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/users/12/roles/4?branchId=8", {
      method: "DELETE",
      headers: { "X-Branch-Id": "8" },
    }, "access-token"));
    expect(await screen.findByRole("status")).toHaveTextContent("Branch role assignment revoked.");
  });
});
