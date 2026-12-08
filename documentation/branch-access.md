# Branch API and access scope

The branch read API is mounted under `/api/v1/branches` and requires a Bearer access token.

## Permission

The API uses `branches.view` for reads and `branches.manage` for global branch creation and updates. The RBAC seed adds both permissions to the catalogue and grants them to the global Super Administrator role. Other roles must receive an explicit grant at the appropriate scope. Branch administration endpoints additionally require a global authorization context; a branch-scoped account cannot create or update branches even if it sends a different branch header.

## Endpoints

- `GET /api/v1/branches`
  - Without `X-Branch-Id`, requires a global `branches.view` grant and returns the branch catalogue.
  - With `X-Branch-Id: <id>`, authorizes the requested branch through RBAC and returns only that branch.
- `GET /api/v1/branches/:branchId`
  - Returns one branch after permission and scope checks.
  - A branch-scoped administrator cannot read a different branch by changing the path parameter.
- `POST /api/v1/branches`
  - Requires global `branches.manage` permission.
  - Accepts a required name (1–120 characters) and optional unique code (up to 80 characters).
- `PATCH /api/v1/branches/:branchId`
  - Requires global `branches.manage` permission.
  - Updates the name and/or code; sending `code: null` clears the code.
  - Duplicate codes return HTTP 409. Invalid inputs return HTTP 400.

The API returns only branch identifiers, names, codes, and creation timestamps. It does not expose branch-related user or financial records.

## Frontend behaviour

The dashboard first attempts to load the global branch catalogue. If the account is branch-scoped, it retries only for branch IDs already present in the authenticated user's role assignments, passing each ID in `X-Branch-Id`. The selector therefore uses server-authorized branch records rather than a hard-coded list.

The global dashboard includes branch creation and editing controls for accounts with a global role assignment. The branch-management API still independently requires `branches.manage` at global scope. Branches are not hard-deleted: membership, attendance, finance, and transfer history may reference them. No deactivation field exists in the current data model, so deactivation is not offered. Selecting a branch currently establishes the dashboard's active branch context only. Feature modules must still send `X-Branch-Id` on each branch-scoped API request, and every backend endpoint must independently enforce its permission and branch scope. Hiding a branch or control in the frontend is not an authorization boundary.

## Validation

The PostgreSQL RBAC integration suite covers global branch listing, branch-scoped listing, denial when a branch-scoped user requests a different branch, global branch creation and update, invalid input, duplicate branch codes, and denial of branch creation by a branch-scoped administrator. CI validates the Prisma schema, applies migrations to a clean PostgreSQL database, compiles the backend, and runs the integration suite.
