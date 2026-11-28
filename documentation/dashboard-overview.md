# Dashboard overview

The dashboard overview endpoint returns live database statistics for the selected branch. It does not calculate totals from the frontend's paginated lists.

## Endpoint

- `GET /dashboard/summary` — requires a bearer access token, `members.view`, and an active branch supplied with `X-Branch-Id`.

The member summary includes:
- Total registered members.
- Active and inactive members.
- Members created during the current UTC calendar month.

When the caller also has `attendance.view`, the response includes the number of service sessions in the current UTC calendar month and attendance status counts for the latest service session.

Attendance statistics are omitted for callers without `attendance.view`. All queries are scoped to the active branch; the endpoint does not expose data from other branches.

The latest-service breakdown counts saved attendance records only. Members who were not marked are not counted as absent.
