# Frontend module navigation

The dashboard is organized into dedicated Next.js routes:

- `/dashboard`: branch overview and six-month trends.
- `/dashboard/members`: member records, transfer workflows, status history and attendance history.
- `/dashboard/attendance`: service sessions, attendance marking and reports.
- `/dashboard/finance`: transactions, approvals and financial reports.
- `/dashboard/administration`: user/role administration, branch role permissions, global role permissions and branch management.

The nested dashboard layout protects all routes through the existing authentication provider and `ProtectedRoute`. It loads the signed-in profile and resolves visible branches once for the shared layout. The selected branch is held in the layout provider, so it remains consistent while navigating between modules.

Module components receive the access token and selected branch ID from the shared workspace context. They continue to call the existing API endpoints. The API remains authoritative for permissions and branch isolation; displaying a navigation link or administrative component does not grant access.

The dashboard no longer mounts every module on the overview route. Module data is loaded when its route is opened, reducing unnecessary concurrent requests and keeping each workspace focused.
