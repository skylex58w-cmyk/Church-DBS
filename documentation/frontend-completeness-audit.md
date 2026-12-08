# Frontend completeness audit

Audit date: 2026-11-30
Repository branch: `fix/phase-1-backend-compilation`

## Scope and method

Compared the frontend App Router pages and components with the API routers mounted by `backend/src/routes.ts` and the separately mounted RBAC administration router. This is a source-level integration audit; it does not claim browser-based end-to-end validation.

## Current implementation

| Area | Frontend state | API integration / gaps |
|---|---|---|
| Sign-in and session lifecycle | Implemented | Login, refresh restoration, logout, in-memory access token, HttpOnly refresh cookie. Needs browser E2E coverage for expiry, reload and logout. |
| Dashboard and account profile | Implemented | Loads current user, branch list, summary and trends. Branch selection is present. |
| Branch access | Partial | Branch list and branch detail are available to authorized users. Frontend selects an active branch. No branch create, edit, deactivate or branch administration API is currently mounted. |
| Member management | Implemented | Directory, profile, create/edit, export, reports, status workflow/history, transfers/history/report/export, and member attendance history are wired. |
| Attendance | Implemented | Session creation, session detail, marking, date-range report and CSV export are wired. |
| Finance | Implemented with permission caveat | Transaction listing/creation, summary, date-range report, CSV export, approve/reject actions are wired. The UI must be verified under distinct record-only and approval-capable accounts; server permissions remain authoritative. |
| User administration | Backend-only | `GET/POST /users` exist, but no frontend user listing or creation screen. |
| Role assignment | Backend-only | `GET /admin/roles`, `GET /admin/permissions`, `POST /users/:userId/roles`, and `DELETE /users/:userId/roles/:roleId` exist, but there is no frontend role assignment/revocation screen. |
| Role permission administration | Backend-only / incomplete API | Permission grants can be added through `POST /admin/roles/:roleId/permissions`. There is no corresponding revoke endpoint and no frontend editor. |
| Church settings | Missing | No settings page or settings API module found in the mounted route set. |
| Global navigation and shell | Partial | Dashboard is the main authenticated workspace and embeds the operational modules. No dedicated navigation shell with module-level route separation is present. |

## Priority findings

1. **User and role administration is the highest-priority frontend gap.** The backend already exposes user listing/creation and role assignment/revocation, but administrators cannot perform those tasks through the UI.
2. **Permission management is incomplete.** The backend can list roles and permissions and add grants, but has no grant-revocation endpoint. Do not build a UI that implies full permission editing until the API supports safe revocation and the frontend can show the effective scope.
3. **Branch administration is not currently a CRUD feature.** The existing branch API is read-only. The branch selector should be described as active-branch context selection, not branch management.
4. **Finance controls require role-based browser testing.** The UI includes approval controls, while the API separately enforces `finance.approve`; verify that users without that permission cannot see or successfully invoke approval actions.
5. **Operational modules are embedded in one dashboard page.** This is usable for the current scope but should eventually move to dedicated routes with consistent loading, empty, error, and access-denied states.

## Recommended delivery sequence

- First: add a user administration screen for listing/creating administrators and assigning/revoking roles at the selected branch scope. Reuse the existing API; do not weaken server-side RBAC.
- Second: complete permission grant lifecycle in the backend, then add a permission editor.
- Third: introduce dedicated routes/navigation for members, attendance and finance, retaining the existing tested components.
- Fourth: define branch creation/update/deactivation requirements before adding branch administration.
- Fifth: add browser E2E tests for global administrators, branch administrators, and users with restricted permissions.

## Validation notes

The latest backend workflow at the time of this audit compiled the backend and applied all migrations, but one integration test failed because its member-history fixture reused a member that already had an attendance record. The fixture was changed to create a dedicated temporary member and clean it up after the test. The corrected workflow must complete successfully before this feature is marked validated.

No merge to `main` was performed.
