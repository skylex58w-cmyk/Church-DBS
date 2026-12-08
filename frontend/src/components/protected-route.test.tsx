import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProtectedRoute } from "@/components/protected-route";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("@/components/auth-provider", () => ({
  useAuth: mocks.useAuth,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

describe("ProtectedRoute", () => {
  beforeEach(() => {
    mocks.replace.mockReset();
  });

  it("shows a session restoration state while authentication is loading", () => {
    mocks.useAuth.mockReturnValue({ isAuthenticated: false, isLoading: true });
    render(<ProtectedRoute><p>Private content</p></ProtectedRoute>);

    expect(screen.getByText("Restoring secure session…")).toBeInTheDocument();
    expect(screen.queryByText("Private content")).not.toBeInTheDocument();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("redirects unauthenticated users to the login page", async () => {
    mocks.useAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
    render(<ProtectedRoute><p>Private content</p></ProtectedRoute>);

    expect(screen.queryByText("Private content")).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/login"));
  });

  it("renders protected content for an authenticated user", () => {
    mocks.useAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    render(<ProtectedRoute><p>Private content</p></ProtectedRoute>);

    expect(screen.getByText("Private content")).toBeInTheDocument();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
