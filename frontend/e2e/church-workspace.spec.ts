import { expect, test, type Page, type Route } from "@playwright/test";

const apiPattern = "**/api/v1/**";

function envelope(data: unknown, status = 200) {
  return {
    status,
    contentType: "application/json",
    body: JSON.stringify(status >= 400
      ? { success: false, error: { code: "TEST_ERROR", message: typeof data === "string" ? data : "Request failed" } }
      : { success: true, data }),
  };
}

async function installApi(page: Page, initiallyAuthenticated = false) {
  let authenticated = initiallyAuthenticated;
  let transactions: Array<Record<string, unknown>> = [];
  let attendanceSessions: Array<Record<string, unknown>> = [{
    id: 501, title: "Sunday Service", serviceDate: "2026-11-29T00:00:00.000Z",
    serviceType: "Sunday Service", _count: { records: 1 },
  }];
  let attendanceRecords: Array<Record<string, unknown>> = [{
    id: 801, memberId: 31, status: "PRESENT",
    member: { firstName: "Ada", lastName: "James", middleName: null },
  }];
  let users: Array<Record<string, unknown>> = [{
    id: 10, email: "admin@example.test", createdAt: "2026-01-01T00:00:00.000Z",
    roles: [{ id: 91, roleId: 1, branchId: 1, role: { id: 1, name: "Administrator", description: null }, branch: { id: 1, name: "Central Branch", code: "CENTRAL" } }],
  }];
  const permissions = [
    { id: 11, name: "attendance.view", description: "View attendance" },
    { id: 12, name: "attendance.manage", description: "Manage attendance" },
  ];
  let roleGrants: Array<Record<string, unknown>> = [];
  const branchRequests: Array<{ path: string; method: string; branchId: string | null }> = [];

  await page.route(apiPattern, async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1", "");
    const method = request.method();
    const branchId = request.headers()["x-branch-id"] || null;
    branchRequests.push({ path, method, branchId });

    const respond = (data: unknown, status = 200) => route.fulfill(envelope(data, status));

    if (path === "/auth/refresh" && method === "POST") {
      if (!authenticated) return respond("No active session", 401);
      return respond({ token: "e2e-access-token", tokenType: "Bearer", expiresIn: "15m", refreshTokenExpiresIn: 604800 });
    }
    if (path === "/auth/login" && method === "POST") {
      authenticated = true;
      return respond({ token: "e2e-access-token", tokenType: "Bearer", expiresIn: "15m", refreshTokenExpiresIn: 604800 });
    }
    if (path === "/auth/logout" && method === "POST") {
      authenticated = false;
      return respond({ loggedOut: true });
    }
    if (path === "/auth/me" && method === "GET") {
      return respond({
        id: 10,
        email: "admin@example.test",
        fullName: "E2E Administrator",
        roleAssignments: [
          { branchId: 1, permissions: ["users.manage", "roles.manage", "attendance.view", "attendance.manage"], branch: { id: 1, name: "Central Branch", code: "CENTRAL" }, role: { id: 1, name: "Administrator", description: null } },
          { branchId: 2, permissions: ["users.manage", "roles.manage", "attendance.view", "attendance.manage"], branch: { id: 2, name: "North Branch", code: "NORTH" }, role: { id: 1, name: "Administrator", description: null } },
        ],
      });
    }
    if (path === "/branches" && method === "GET") {
      return respond([
        { id: 1, name: "Central Branch", code: "CENTRAL", createdAt: "2026-01-01T00:00:00.000Z" },
        { id: 2, name: "North Branch", code: "NORTH", createdAt: "2026-01-02T00:00:00.000Z" },
      ]);
    }
    if (path === "/dashboard/summary" && method === "GET") {
      return respond({
        members: { total: 42, active: 38, inactive: 4, newThisMonth: 3 },
        attendance: { sessionsThisMonth: 4, latestService: null },
      });
    }
    if (path === "/dashboard/trends" && method === "GET") {
      return respond({ range: { from: "2026-07-01", to: "2026-12-01" }, attendanceIncluded: false, months: [] });
    }
    if (path === "/members" && method === "GET") {
      return respond([{
        id: 31,
        firstName: "Ada",
        lastName: "James",
        middleName: null,
        phone: "08000000000",
        email: "ada@example.test",
        gender: "FEMALE",
        dateOfBirth: null,
        address: null,
        maritalStatus: null,
        membershipStatus: "ACTIVE",
        joinedAt: "2026-01-01T00:00:00.000Z",
      }]);
    }
    if (path === "/members/report" && method === "GET") {
      return respond({
        total: 1,
        byStatus: { ACTIVE: 1, INACTIVE: 0, TRANSFERRED: 0, DECEASED: 0 },
        joinedThisMonth: 0,
        generatedAt: "2026-12-01T00:00:00.000Z",
      });
    }
    if (path.startsWith("/members/transfers/report") && method === "GET") {
      return respond({
        outgoing: 0, incoming: 0, total: 0, records: [],
        pagination: { page: 1, pageSize: 25, totalRecords: 0, totalPages: 0 },
        generatedAt: "2026-12-01T00:00:00.000Z",
      });
    }
    if (path === "/attendance" && method === "GET") return respond(attendanceSessions);
    if (path === "/attendance" && method === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      const created = {
        id: 502, title: body.title, serviceDate: `${body.serviceDate}T00:00:00.000Z`,
        serviceType: body.serviceType, _count: { records: 0 },
      };
      attendanceSessions = [created, ...attendanceSessions];
      attendanceRecords = [];
      return respond(created);
    }
    if (path === "/attendance/501" && method === "GET" || path === "/attendance/502" && method === "GET") {
      const session = attendanceSessions.find((item) => item.id === Number(path.split("/")[2]));
      return respond({ ...session, records: attendanceRecords });
    }
    if (/^\/attendance\/\d+\/records$/.test(path) && method === "PUT") {
      const body = request.postDataJSON() as { records: Array<{ memberId: number; status: string }> };
      attendanceRecords = body.records.map((record, index) => ({
        id: 900 + index, memberId: record.memberId, status: record.status,
        member: { firstName: "Ada", lastName: "James", middleName: null },
      }));
      attendanceSessions = attendanceSessions.map((item) => item.id === Number(path.split("/")[2])
        ? { ...item, _count: { records: attendanceRecords.length } } : item);
      return respond({ saved: attendanceRecords.length });
    }
    if (path === "/users" && method === "GET") return respond(users);
    if (path === "/users" && method === "POST") {
      const body = request.postDataJSON() as { email: string };
      const created = { id: 20, email: body.email, createdAt: "2026-12-01T00:00:00.000Z", roles: [] };
      users = [...users, created];
      return respond({ id: created.id, email: created.email });
    }
    if (path === "/admin/roles" && method === "GET") {
      return respond([{ id: 2, name: "Attendance Clerk", description: null, assignable: true, rolePermission: roleGrants }]);
    }
    if (path === "/admin/permissions" && method === "GET") return respond(permissions);
    if (/^\/users\/\d+\/roles$/.test(path) && method === "POST") {
      const userId = Number(path.split("/")[2]);
      const body = request.postDataJSON() as { roleId: number; branchId: number };
      const assignment = {
        id: 92, roleId: body.roleId, branchId: body.branchId,
        role: { id: body.roleId, name: "Attendance Clerk", description: null },
        branch: { id: body.branchId, name: "Central Branch", code: "CENTRAL" },
      };
      users = users.map((user) => user.id === userId ? { ...user, roles: [...(user.roles as Array<Record<string, unknown>>), assignment] } : user);
      return respond(assignment);
    }
    if (/^\/admin\/roles\/\d+\/permissions$/.test(path) && method === "POST") {
      const body = request.postDataJSON() as { permissionId: number; branchId: number | null };
      const permission = permissions.find((item) => item.id === body.permissionId)!;
      const grant = {
        id: 93, permissionId: body.permissionId, branchId: body.branchId,
        permission, branch: body.branchId === null ? null : { id: body.branchId, name: "Central Branch", code: "CENTRAL" },
      };
      roleGrants = [...roleGrants, grant];
      return respond(grant);
    }
    if (/^\/admin\/roles\/\d+\/permissions\/\d+$/.test(path) && method === "DELETE") {
      const permissionId = Number(path.split("/").at(-1));
      roleGrants = roleGrants.filter((grant) => grant.permissionId !== permissionId);
      return respond({ revoked: true });
    }
    if (path === "/finance" && method === "GET") return respond(transactions);
    const decisionPath = path.split("/");
    if (decisionPath.length === 4 && decisionPath[1] === "finance" && Number.isInteger(Number(decisionPath[2])) && decisionPath[2] !== "" && decisionPath[3] === "decision" && method === "POST") {
      const transactionId = Number(path.split("/")[2]);
      const body = request.postDataJSON() as { decision: "APPROVE" | "REJECT"; reason?: string };
      transactions = transactions.map((row) => row.id === transactionId
        ? { ...row, status: body.decision === "APPROVE" ? "APPROVED" : "REJECTED", rejectionReason: body.reason ?? null }
        : row);
      const updated = transactions.find((row) => row.id === transactionId);
      return respond(updated ?? "Transaction not found", updated ? 200 : 404);
    }
    if (path === "/finance/summary" && method === "GET") {
      return respond({
        currency: "NGN",
        approvedIncomeAmount: "0.00",
        approvedExpenseAmount: "0.00",
        netApprovedAmount: "0.00",
        pendingAmount: "0.00",
        approvedIncomeCount: 0,
        approvedExpenseCount: 0,
        pendingCount: transactions.length,
        rejectedCount: 0,
        transactionCount: transactions.length,
      });
    }
    if (path === "/finance" && method === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      const created = {
        id: 701,
        type: body.type,
        category: body.category,
        amount: body.amount,
        currency: "NGN",
        description: body.description ?? null,
        reference: body.reference ?? null,
        transactionDate: `${body.transactionDate}T00:00:00.000Z`,
        status: "PENDING",
        rejectionReason: null,
        recordedBy: { id: 10, fullName: "E2E Administrator", email: "admin@example.test" },
        approvedBy: null,
        approvedAt: null,
      };
      transactions = [created, ...transactions];
      return respond(created);
    }
    return respond(`Unhandled test API route: ${method} ${path}`, 404);
  });

  return { branchRequests };
}

test("unauthenticated visitors are redirected away from dashboard modules", async ({ page }) => {
  await installApi(page);
  await page.goto("/dashboard/finance");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Sign in to your account" })).toBeVisible();
});

test("administrator can sign in, navigate modules, record finance and retain branch selection", async ({ page }) => {
  const { branchRequests } = await installApi(page);

  await page.goto("/login");
  await page.getByLabel("Email address").fill("admin@example.test");
  await page.getByLabel("Password").fill("valid-test-password");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Dashboard overview" })).toBeVisible();
  await expect(page.getByText("E2E Administrator")).toBeVisible();

  await page.getByRole("link", { name: "Finance", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/finance$/);
  await expect(page.getByRole("heading", { name: "Finance management" })).toBeVisible();

  await page.getByLabel(/Category/).fill("Tithes");
  await page.getByLabel(/Amount/).fill("15000.00");
  await page.getByLabel(/Transaction date/).fill("2026-12-01");
  await page.getByLabel("Reference").fill("E2E-RECEIPT-01");
  await page.getByRole("button", { name: "Submit for approval" }).click();

  await expect(page.getByRole("status")).toContainText("Transaction recorded and submitted for approval.");
  await expect(page.getByText("Tithes")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Tithes" }).getByText("PENDING")).toBeVisible();

  await page.getByLabel("Active branch").selectOption("2");
  await expect.poll(() => branchRequests.some((item) => item.path === "/finance" && item.method === "GET" && item.branchId === "2")).toBe(true);

  await page.reload();
  await expect(page.getByLabel("Active branch")).toHaveValue("2");
  await expect(page.getByRole("heading", { name: "Finance management" })).toBeVisible();
});


test("member and attendance modules load records within the active branch", async ({ page }) => {
  const { branchRequests } = await installApi(page, true);

  await page.goto("/dashboard/members");
  await expect(page.getByRole("heading", { name: "Member directory" })).toBeVisible();
  await expect(page.getByText("Ada James")).toBeVisible();

  await page.getByRole("link", { name: "Attendance", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/attendance$/);
  await expect(page.getByRole("heading", { name: "Attendance management" })).toBeVisible();
  await expect(page.getByText("Sunday Service").first()).toBeVisible();
  await expect(page.getByText("Ada James")).toBeVisible();

  expect(branchRequests.some((item) => item.path === "/members" && item.branchId === "1")).toBe(true);
  expect(branchRequests.some((item) => item.path === "/attendance" && item.branchId === "1")).toBe(true);

  await page.getByLabel("Active branch").selectOption("2");
  await expect.poll(() => branchRequests.some((item) => item.path === "/members" && item.branchId === "2")).toBe(true);
  await expect.poll(() => branchRequests.some((item) => item.path === "/attendance" && item.branchId === "2")).toBe(true);
});


test("administrator creates a service session and saves attendance statuses", async ({ page }) => {
  const { branchRequests } = await installApi(page, true);
  let savedPayload: unknown = null;

  await page.route(apiPattern, async (route: Route) => {
    if (route.request().method() === "PUT" && new URL(route.request().url()).pathname.endsWith("/attendance/502/records")) {
      savedPayload = route.request().postDataJSON();
    }
    await route.fallback();
  });

  await page.goto("/dashboard/attendance");
  await expect(page.getByRole("heading", { name: "Attendance management" })).toBeVisible();
  await page.getByLabel("Session title").fill("Wednesday Bible Study");
  await page.getByLabel("Service date").fill("2026-12-02");
  await page.getByLabel("Service type").fill("Bible Study");
  await page.getByRole("button", { name: "Create session" }).click();
  await expect(page.getByRole("status")).toContainText("Attendance session created.");
  await expect(page.getByRole("heading", { name: "Wednesday Bible Study" })).toBeVisible();

  await page.getByLabel("Attendance status for Ada James").selectOption("LATE");
  await page.getByRole("button", { name: "Save attendance" }).click();
  await expect(page.getByRole("status")).toContainText("Saved attendance for 1 member(s).");
  expect(savedPayload).toEqual({ records: [{ memberId: 31, status: "LATE" }] });
  expect(branchRequests.some((item) => item.path === "/attendance" && item.method === "POST" && item.branchId === "1")).toBe(true);
  expect(branchRequests.some((item) => item.path === "/attendance/502/records" && item.method === "PUT" && item.branchId === "1")).toBe(true);
});

test("administrator creates a user, assigns a branch role and manages a branch permission", async ({ page }) => {
  const { branchRequests } = await installApi(page, true);
  let userPayload: unknown = null;
  let assignmentPayload: unknown = null;
  let permissionPayload: unknown = null;

  await page.route(apiPattern, async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/users" && request.method() === "POST") userPayload = request.postDataJSON();
    if (path === "/api/v1/users/20/roles" && request.method() === "POST") assignmentPayload = request.postDataJSON();
    if (path === "/api/v1/admin/roles/2/permissions" && request.method() === "POST") permissionPayload = request.postDataJSON();
    await route.fallback();
  });

  await page.goto("/dashboard/administration");
  await expect(page.getByRole("heading", { name: "User and role management" })).toBeVisible();
  await page.getByLabel("Email address").fill("clerk@example.test");
  await page.getByLabel("Temporary password").fill("long-test-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("Account created for clerk@example.test.");
  await page.getByLabel("Role to assign to clerk@example.test").selectOption("2");
  await page.getByRole("button", { name: "Assign role" }).last().click();
  await expect(page.getByRole("status")).toContainText("Role assigned to the selected branch.");
  expect(userPayload).toEqual({ email: "clerk@example.test", password: "long-test-password-123" });
  expect(assignmentPayload).toEqual({ roleId: 2, branchId: 1 });

  await expect(page.getByRole("heading", { name: "Role permissions", exact: true })).toBeVisible();
  await page.getByLabel("Role", { exact: true }).first().selectOption("2");
  await page.getByRole("combobox").filter({ has: page.locator('option[value="12"]') }).first().selectOption("12");
  await page.getByRole("button", { name: "Grant permission" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Permission granted to the role in the selected branch." })).toBeVisible();
  expect(permissionPayload).toEqual({ permissionId: 12, branchId: 1 });
  expect(branchRequests.some((item) => item.path === "/users" && item.method === "POST" && item.branchId === "1")).toBe(true);
  expect(branchRequests.some((item) => item.path === "/users/20/roles" && item.method === "POST" && item.branchId === "1")).toBe(true);
  expect(branchRequests.some((item) => item.path === "/admin/roles/2/permissions" && item.method === "POST" && item.branchId === "1")).toBe(true);
});

test("finance clerk rejects a pending transaction with an audited reason", async ({ page }) => {
  await installApi(page, true);
  let decisionPayload: unknown = null;

  await page.route(apiPattern, async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/finance/701/decision" && request.method() === "POST") {
      decisionPayload = request.postDataJSON();
    }
    await route.fallback();
  });

  await page.goto("/dashboard/finance");
  await expect(page.getByRole("heading", { name: "Finance management" })).toBeVisible();
  await page.getByLabel(/Category/).fill("Building Fund");
  await page.getByLabel(/Amount/).fill("2500");
  await page.getByLabel(/Transaction date/).fill("2026-12-02");
  await page.getByRole("button", { name: "Submit for approval" }).click();
  await expect(page.getByText("Building Fund")).toBeVisible();

  await page.getByLabel("Rejection reason for transaction 701").fill("Receipt details are incomplete.");
  await page.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByRole("status")).toContainText("Transaction rejected.");
  await expect(page.getByRole("row").filter({ hasText: "Building Fund" }).getByText("REJECTED")).toBeVisible();
  expect(decisionPayload).toEqual({ decision: "REJECT", reason: "Receipt details are incomplete." });
});
