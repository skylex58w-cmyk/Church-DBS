# Attendance management

## Data ownership
An attendance session belongs to exactly one branch. Each record links one member to one session and is unique per session/member pair. The database prevents deleting a member while attendance records refer to that member. Deleting a session cascades to its attendance records.

Attendance statuses accepted by the API are `PRESENT`, `ABSENT`, `LATE`, and `EXCUSED`. Attendance is recorded against existing members in the active branch only. Attendance records do not duplicate member demographic data.

## API
All routes require a bearer access token and an active branch context supplied through `X-Branch-Id`.

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| GET | `/` | `attendance.view` | List up to 200 sessions in the active branch |
| GET | `/report?from=YYYY-MM-DD&to=YYYY-MM-DD` | `attendance.view` | Return branch-scoped session and status totals for an inclusive date range |
| POST | `/` | `attendance.create` | Create a session for the active branch |
| GET | `/:sessionId` | `attendance.view` | Read a session and its recorded attendance |
| PUT | `/:sessionId/records` | `attendance.update` | Create or update attendance for 1–500 members |

The API assigns the branch from authenticated request context; it does not accept a branch ID from the request body. Session lookups are branch-scoped. Attendance submission verifies both that the session and every member belong to the active branch before saving records. A member may appear only once in a submission.

## Attendance reports

- `GET /report?from=YYYY-MM-DD&to=YYYY-MM-DD` requires both dates, validates real calendar dates, and rejects a start date later than the end date.
- The report is scoped to the authenticated active branch and includes the number of sessions, total marked records, counts for PRESENT, ABSENT, LATE, and EXCUSED, plus per-session counts.
- Counts are based on saved attendance records. The API does not infer missing records as ABSENT and does not calculate an attendance rate using current membership totals.
- The attendance screen can export the selected report as CSV. The export contains the same date-range summary and per-session breakdown.

## Permissions
The seed catalogue includes `attendance.view`, `attendance.create`, and `attendance.update`. Grant these at the intended global or branch scope through the existing RBAC administration workflow.

## Migration
Apply the migration from `backend` using `npm run prisma:migrate:deploy`. Back up a production database before applying migrations.

## Current scope
This stage provides attendance sessions, per-member status recording, date-range reports, and CSV export. It does not yet include bulk import, check-in devices, notifications, or recurring service templates.
