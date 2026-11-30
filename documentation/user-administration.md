# User and role administration

## Frontend

The dashboard now includes branch-scoped User and role management and Role permissions panels.

Administrators with `users.manage` can:
- List accounts assigned to the selected branch.
- See accounts that have no role assignments yet, so a newly created account can be onboarded.
- Create an account with an email address and a password of at least 12 characters.

Administrators with `roles.manage` can additionally:
- View roles available at the selected scope.
- Assign an eligible role to an account for the selected branch.
- Revoke a role assignment for the selected branch.
- Grant permissions to a role in the selected branch, subject to server-side delegation checks.
- Revoke a role's branch-specific permission grants. Global grants are displayed read-only in the branch workspace.

Global role assignments are displayed as global and cannot be revoked from a branch-scoped workspace. The API remains authoritative for all access checks.

## API behavior

### User listing

`GET /users` requires `users.manage` and uses the active branch context. For branch-scoped administrators it returns:
- Accounts with at least one assignment in the active branch.
- Accounts with no role assignments, enabling first-time onboarding.

Accounts assigned only to other branches and accounts with only global assignments are not returned in a branch-scoped listing. Returned user records include role assignment IDs, role names, descriptions, and branch scope. Password hashes are never selected.

### User creation

`POST /users` requires `users.manage`. It accepts a valid email and password with a minimum length of 12 characters. Account creation does not automatically grant access; a separate role assignment is required.

### Role discovery and assignment

`GET /admin/roles` requires `roles.manage`. Each returned role includes an `assignable` boolean calculated for the current administrator and branch scope. The frontend only offers roles marked assignable.

A role is assignable only when all its grants are at the requested scope and the administrator already holds every permission being delegated. The assignment endpoint repeats these checks server-side.

- `POST /users/:userId/roles` assigns a role at the active branch scope.
- `POST /admin/roles/:roleId/permissions` grants a permission at the requested scope.
- `DELETE /admin/roles/:roleId/permissions/:permissionId?branchId=<id>` revokes a permission grant. Omit `branchId` only when targeting a global grant.
- `DELETE /users/:userId/roles/:roleId?branchId=<id>` revokes an assignment at the specified branch scope.

Branch-scoped administrators cannot create or revoke global grants or modify another branch. Global administrators can operate at the requested branch scope when their permission grants authorize it. The revocation endpoint returns 404 when the exact role/permission/scope grant does not exist and prevents an administrator from removing `roles.manage` from a role assigned to their own account at that scope.

## Validation

The integration suite covers branch-scoped user visibility, visibility of unassigned accounts, role assignability metadata, branch isolation, and role assignment authorization. Frontend validation is handled by the repository's frontend workflow.

## Known limitations

- There is no password reset or account deactivation workflow yet.
- User creation does not send an invitation or password-reset email; the administrator must communicate the initial credential through a secure channel.
- Global permission grants are currently displayed read-only in the branch workspace; a separate global-scope administration experience is not yet implemented.
- Branch creation, editing, and deactivation are not implemented.
