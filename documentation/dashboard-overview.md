# Dashboard overview and trends

The dashboard reporting endpoints return live database statistics for the selected branch. They do not calculate totals from frontend lists or capped history responses.

## Endpoints

- `GET /dashboard/summary` — requires a bearer access token, `members.view`, and an active branch supplied with `X-Branch-Id`.
- `GET /dashboard/trends` — requires the same authentication, permission, and branch context; returns the current month and previous five calendar months.

## Summary

The summary includes total registered members, active and inactive members, and members created during the current UTC calendar month.

When the caller also has `attendance.view`, the response includes the number of service sessions in the current UTC calendar month and attendance status counts for the latest service session. Attendance statistics are omitted for callers without `attendance.view`.

## Trends

The trends endpoint returns six monthly buckets:
- New members created in each month.
- Cumulative members registered by the end of each month, including the baseline before the six-month window.
- When the caller has `attendance.view`: service-session count and saved attendance-record counts for PRESENT, LATE, ABSENT, and EXCUSED statuses.

Attendance metrics are based on saved attendance records only. Members who were not marked are not assumed absent. Empty months are returned with zero values so the frontend can display a continuous six-month range.

## Security and date handling

All queries are scoped to the authenticated active branch. The endpoint does not expose data from other branches. Calendar-month boundaries are calculated in UTC. Attendance statistics are omitted for callers without `attendance.view`.
