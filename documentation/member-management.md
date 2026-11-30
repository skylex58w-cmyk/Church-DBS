# Member records and branch isolation

## Data ownership
A member is a church person record, not a system login account. Every member belongs to exactly one branch through the required `branchId` foreign key. Branch deletion is restricted while member records exist.

The initial member record contains names, optional contact and demographic details, membership status, join date, and timestamps. Dates of birth and join dates are stored as SQL dates. Membership status is limited by the API to `ACTIVE`, `INACTIVE`, `TRANSFERRED`, or `DECEASED`.

## API
All endpoints are mounted under `/api/v1/members` and require a bearer access token plus an active branch context via `X-Branch-Id`.

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| GET | `/` | `members.view` | List up to 200 members in the active branch; optional `search` |
| GET | `/report` | `members.view` | Return branch-scoped membership totals, status breakdown, and members who joined this month |
| GET | `/transfers/report` | `members.view` | Return incoming/outgoing transfer totals and a paginated branch-scoped transfer audit list (default 25, maximum 100 per page; accepts `page` and `pageSize`) |
| GET | `/transfers/report/export` | `members.view` | Download all branch-related transfer audit records as a CSV file |
| POST | `/:memberId/status` | `members.status.update` | Change membership status through the audited status workflow |
| GET | `/:memberId/attendance?page=1&pageSize=25` | `members.view` | Return branch-scoped attendance history, status totals, and pagination for a member |
| GET | `/:memberId/status-history` | `members.view` | Read the member's immutable status-change history |
| GET | `/export` | `members.view` | Return all member records in the active branch for CSV export |
| GET | `/:memberId` | `members.view` | Read one member profile in the active branch |
| POST | `/` | `members.create` | Create a member in the active branch |
| PATCH | `/:memberId` | `members.update` | Update profile fields; status changes are rejected here and must use the dedicated status workflow |
| POST | `/:memberId/transfer` | `members.transfer` | Transfer a member to another authorized branch |\n| GET | `/:memberId/transfers` | `members.view` | Read transfer history for a member record in the active branch |

The server assigns the branch from the authenticated request context. A submitted `branchId` in a create payload is ignored. Read and update queries include both member ID and active branch ID; a record in another branch is reported as not found. This avoids exposing whether an out-of-scope member ID exists.

## Attendance history

`GET /:memberId/attendance` returns attendance records for a member only when that member belongs to the authenticated active branch. Each record includes the service session title, date, service type, saved status, and mark timestamp. The response includes overall PRESENT, ABSENT, LATE, and EXCUSED totals plus server-side pagination (`page` defaults to 1; `pageSize` defaults to 25 and is limited to 100). Invalid pagination values return HTTP 400. A member from another branch is returned as not found; attendance from another branch is never exposed.

## Membership report

`GET /report` aggregates records directly in PostgreSQL for the active branch. It returns the total member count, counts for `ACTIVE`, `INACTIVE`, `TRANSFERRED`, and `DECEASED` (including zero-count statuses), and the number of members whose `joinedAt` date falls in the current UTC calendar month. The report does not rely on the 200-record directory response, so totals remain accurate for larger branches. The frontend displays these totals and provides a CSV export that retrieves all records from `/export`; the export is branch-scoped and uses the same member field selection as the directory. The member-management screen also displays the branch transfer report with incoming/outgoing totals and the 200 most recent transfer records, including direction, other branch, transfer date, and recording user. The report can be refreshed independently. The on-screen history uses server-side pagination (25 records per page by default); page and page size are validated by the API. The separate CSV export still returns the complete branch-scoped history. The Export CSV action downloads the complete branch-scoped transfer history (not only the 200 rows shown in the screen), including direction, member, both branches, timestamp, recording administrator, and reason. CSV values are quoted and formula-leading values are neutralized to reduce spreadsheet formula-injection risk. The directory also provides a profile view that retrieves the selected record from `GET /:memberId`, rather than relying only on the limited list response.

## Status lifecycle and audit history

Membership status cannot be changed through the general profile `PATCH` endpoint. Use `POST /:memberId/status` with `status` (`ACTIVE`, `INACTIVE`, or `DECEASED`) and an optional reason. Only `ACTIVE` ↔ `INACTIVE`, and either of those statuses → `DECEASED`, are allowed. `DECEASED` and `TRANSFERRED` are terminal source-record states. Each successful status change is written transactionally to `MemberStatusChange` with the previous/new status, branch, actor, reason, and timestamp. Transfer operations also write a `TRANSFERRED` status event in the same transaction as the member clone and transfer audit. The migration backfills existing transfer events with `previousStatus: UNKNOWN` because the prior status was not retained in the original transfer table; it does not invent a historical value.

`GET /:memberId/status-history` is scoped to the active branch. `GET /transfers/report` returns incoming/outgoing counts and up to 200 recent transfer events involving the active branch. It does not disclose transfers unrelated to that branch.

## Permission setup
The permissions `members.view`, `members.create`, `members.update`, `members.transfer`, and `members.status.update` are part of the seeded permission catalogue. They must be granted to the relevant role at the appropriate global or branch scope. A branch administrator cannot gain access to another branch by changing the client-supplied header because RBAC validates that scope against the user's assignments and grants.

## Migration
Apply the migration with `npm run prisma:migrate:deploy` from `backend`. The migrations create the `Member`, `MemberTransfer`, and `MemberStatusChange` tables and their branch/member/user foreign keys. Back up an existing production database before applying migrations.

## Current scope
This stage does not yet implement member deletion, households/families, or pastoral notes. Attendance and membership status changes are handled through their respective workflows. Sensitive pastoral records should not be stored in the general member profile.
