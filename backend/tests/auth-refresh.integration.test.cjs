const { after, before, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const express = require('express');
const authRouter = require('../dist/auth/auth.controller').default;
const usersRouter = require('../dist/users/users.controller').default;

const prisma = new PrismaClient();
const secret = 'integration-test-secret-that-is-at-least-32-characters';
process.env.JWT_SECRET = secret;
process.env.REFRESH_TOKEN_TTL_DAYS = '30';
process.env.AUTH_ALLOWED_ORIGINS = 'http://localhost:3001';
const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const email = `auth-refresh-${suffix}@example.test`;
const password = 'test-password-at-least-12-characters';
let user;
let adminUser;
const adminEmail = `auth-admin-${suffix}@example.test`;
const adminPassword = 'admin-password-at-least-12-characters';
let server;
let baseUrl;
let firstRefreshToken;
let secondRefreshToken;
let testRole;
let testPermission;
let createdTestPermission = false;
let roleManagePermission;
let createdRoleManagePermission = false;
let restrictedRole;
let restrictedPermission;
let createdRestrictedPermission = false;

function tokenHash(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function cookieFrom(response) {
  const header = response.headers.get('set-cookie') || '';
  const match = header.match(/chms_refresh=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}

async function postCookie(path, token) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { origin: 'http://localhost:3001', cookie: `chms_refresh=${encodeURIComponent(token)}` },
  });
}

async function postCookieWithOrigin(path, token, origin) {
  const headers = { cookie: `chms_refresh=${encodeURIComponent(token)}` };
  if (origin !== undefined) headers.origin = origin;
  return fetch(`${baseUrl}${path}`, { method: 'POST', headers });
}

async function get(path, accessToken) {
  return fetch(`${baseUrl}${path}`, {
    method: 'GET',
    headers: { authorization: `Bearer ${accessToken}` },
  });
}

async function post(path, body) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:3001' },
    body: JSON.stringify(body),
  });
}

before(async () => {
  user = await prisma.user.create({
    data: { email, passwordHash: await bcrypt.hash(password, 4) },
  });
  adminUser = await prisma.user.create({ data: { email: adminEmail, passwordHash: await bcrypt.hash(adminPassword, 4) } });
  testRole = await prisma.role.create({ data: { name: `Password reset test role ${suffix}` } });
  testPermission = await prisma.permission.findUnique({ where: { name: 'users.manage' } });
  if (!testPermission) {
    testPermission = await prisma.permission.create({ data: { name: 'users.manage' } });
    createdTestPermission = true;
  }
  roleManagePermission = await prisma.permission.findUnique({ where: { name: 'roles.manage' } });
  if (!roleManagePermission) {
    roleManagePermission = await prisma.permission.create({ data: { name: 'roles.manage' } });
    createdRoleManagePermission = true;
  }
  await prisma.rolePermission.createMany({ data: [
    { roleId: testRole.id, permissionId: testPermission.id, branchId: null },
    { roleId: testRole.id, permissionId: roleManagePermission.id, branchId: null },
  ] });
  await prisma.userRole.create({ data: { userId: adminUser.id, roleId: testRole.id, branchId: null } });
  restrictedRole = await prisma.role.create({ data: { name: `Restricted role ${suffix}` } });
  restrictedPermission = await prisma.permission.findUnique({ where: { name: 'finance.manage' } });
  if (!restrictedPermission) {
    restrictedPermission = await prisma.permission.create({ data: { name: 'finance.manage' } });
    createdRestrictedPermission = true;
  }
  await prisma.rolePermission.create({ data: { roleId: restrictedRole.id, permissionId: restrictedPermission.id, branchId: null } });
  await prisma.userRole.create({ data: { userId: user.id, roleId: restrictedRole.id, branchId: null } });
  const app = express();
  app.use(express.json());
  app.use('/auth', authRouter);
  app.use('/users', usersRouter);
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (adminUser) await prisma.userRole.deleteMany({ where: { userId: adminUser.id } });
  if (restrictedRole) await prisma.userRole.deleteMany({ where: { userId: user.id, roleId: restrictedRole.id } });
  if (restrictedRole) await prisma.rolePermission.deleteMany({ where: { roleId: restrictedRole.id } });
  if (restrictedRole) await prisma.role.delete({ where: { id: restrictedRole.id } });
  if (restrictedPermission && createdRestrictedPermission) await prisma.permission.delete({ where: { id: restrictedPermission.id } });
  if (testRole) await prisma.rolePermission.deleteMany({ where: { roleId: testRole.id } });
  if (testRole) await prisma.role.delete({ where: { id: testRole.id } });
  if (testPermission && createdTestPermission) await prisma.permission.delete({ where: { id: testPermission.id } });
  if (roleManagePermission && createdRoleManagePermission) await prisma.permission.delete({ where: { id: roleManagePermission.id } });
  if (adminUser) await prisma.user.delete({ where: { id: adminUser.id } });
  if (user) await prisma.user.delete({ where: { id: user.id } });
  await prisma.$disconnect();
});

describe('refresh-token session lifecycle', () => {
  it('issues an access token and stores only a hash of the refresh token on login', async () => {
    const response = await post('/auth/login', { email, password });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.success, true);
    assert.equal(body.data.tokenType, 'Bearer');
    assert.ok(body.data.token);
    firstRefreshToken = cookieFrom(response);
    assert.ok(firstRefreshToken);
    assert.equal(Object.hasOwn(body.data, 'refreshToken'), false);
    assert.equal(response.headers.get('set-cookie').toLowerCase().includes('httponly'), true);
    assert.equal(response.headers.get('set-cookie').toLowerCase().includes('samesite=lax'), true);
    assert.equal(jwt.verify(body.data.token, secret).sub, String(user.id));

    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: tokenHash(firstRefreshToken) } });
    assert.ok(stored);
    assert.notEqual(stored.tokenHash, firstRefreshToken);
    assert.equal(stored.userId, user.id);
    assert.equal(stored.revokedAt, null);
  });

  it('returns only the authenticated user profile and role assignments', async () => {
    const login = await post('/auth/login', { email, password });
    assert.equal(login.status, 200);
    const accessToken = (await login.json()).data.token;

    const response = await get('/auth/me', accessToken);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.success, true);
    assert.equal(body.data.id, user.id);
    assert.equal(body.data.email, email);
    assert.equal(Array.isArray(body.data.roleAssignments), true);
    assert.equal(Object.hasOwn(body.data, 'passwordHash'), false);
  });

  it('returns permissions limited to each role assignment scope', async () => {
    const branchA = await prisma.branch.create({ data: { name: `Auth scope A ${suffix}`, code: `AUTH-A-${suffix}` } });
    const branchB = await prisma.branch.create({ data: { name: `Auth scope B ${suffix}`, code: `AUTH-B-${suffix}` } });
    const role = await prisma.role.create({ data: { name: `Auth scope role ${suffix}` } });
    const globalPermission = await prisma.permission.create({ data: { name: `auth.scope.global.${suffix}` } });
    const branchPermission = await prisma.permission.create({ data: { name: `auth.scope.branch.${suffix}` } });
    const otherBranchPermission = await prisma.permission.create({ data: { name: `auth.scope.other.${suffix}` } });

    try {
      await prisma.rolePermission.createMany({ data: [
        { roleId: role.id, permissionId: globalPermission.id, branchId: null },
        { roleId: role.id, permissionId: branchPermission.id, branchId: branchA.id },
        { roleId: role.id, permissionId: otherBranchPermission.id, branchId: branchB.id },
      ] });
      await prisma.userRole.createMany({ data: [
        { userId: user.id, roleId: role.id, branchId: null },
        { userId: user.id, roleId: role.id, branchId: branchA.id },
      ] });

      const login = await post('/auth/login', { email, password });
      assert.equal(login.status, 200);
      const accessToken = (await login.json()).data.token;
      const response = await get('/auth/me', accessToken);
      assert.equal(response.status, 200);
      const assignments = (await response.json()).data.roleAssignments
        .filter((assignment) => assignment.role.id === role.id);

      const globalAssignment = assignments.find((assignment) => assignment.branchId === null);
      const branchAssignment = assignments.find((assignment) => assignment.branchId === branchA.id);
      assert.deepEqual(globalAssignment.permissions, [globalPermission.name]);
      assert.deepEqual(branchAssignment.permissions, [branchPermission.name, globalPermission.name].sort());
      assert.equal(branchAssignment.permissions.includes(otherBranchPermission.name), false);
    } finally {
      await prisma.userRole.deleteMany({ where: { userId: user.id, roleId: role.id } });
      await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
      await prisma.role.delete({ where: { id: role.id } });
      await prisma.permission.deleteMany({ where: { id: { in: [globalPermission.id, branchPermission.id, otherBranchPermission.id] } } });
      await prisma.branch.deleteMany({ where: { id: { in: [branchA.id, branchB.id] } } });
    }
  });

  it('rejects current-user requests without a valid bearer token', async () => {
    const response = await get('/auth/me', '');
    assert.equal(response.status, 401);
  });

  it('rotates a refresh token and rejects reuse while revoking the token family', async () => {
    const response = await postCookie('/auth/refresh', firstRefreshToken);
    assert.equal(response.status, 200);
    const body = await response.json();
    secondRefreshToken = cookieFrom(response);
    assert.ok(secondRefreshToken);
    assert.notEqual(secondRefreshToken, firstRefreshToken);
    assert.equal(jwt.verify(body.data.token, secret).sub, String(user.id));

    const oldRecord = await prisma.refreshToken.findUnique({ where: { tokenHash: tokenHash(firstRefreshToken) } });
    assert.ok(oldRecord.revokedAt);
    assert.equal(oldRecord.replacedByTokenHash, tokenHash(secondRefreshToken));

    const replay = await postCookie('/auth/refresh', firstRefreshToken);
    assert.equal(replay.status, 401);
    assert.equal((await replay.json()).error.code, 'REFRESH_TOKEN_REUSE');

    const activeRecord = await prisma.refreshToken.findUnique({ where: { tokenHash: tokenHash(secondRefreshToken) } });
    assert.ok(activeRecord.revokedAt, 'replay must revoke the active successor token');
    const afterReuse = await postCookie('/auth/refresh', secondRefreshToken);
    assert.equal(afterReuse.status, 401);
  });

  it('revokes a session on logout and treats repeated logout as idempotent', async () => {
    const login = await post('/auth/login', { email, password });
    const refreshToken = cookieFrom(login);

    const logout = await postCookie('/auth/logout', refreshToken);
    assert.equal(logout.status, 200);
    assert.deepEqual((await logout.json()).data, { loggedOut: true });

    const record = await prisma.refreshToken.findUnique({ where: { tokenHash: tokenHash(refreshToken) } });
    assert.ok(record.revokedAt);
    const repeatedLogout = await postCookie('/auth/logout', refreshToken);
    assert.equal(repeatedLogout.status, 200);

    const refresh = await postCookie('/auth/refresh', refreshToken);
    assert.equal(refresh.status, 401);
  });

  it('rejects and revokes an expired refresh token', async () => {
    const login = await post('/auth/login', { email, password });
    assert.equal(login.status, 200);
    const refreshToken = cookieFrom(login);
    const hash = tokenHash(refreshToken);
    await prisma.refreshToken.update({
      where: { tokenHash: hash },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const response = await postCookie('/auth/refresh', refreshToken);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'REFRESH_TOKEN_EXPIRED');
    const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hash } });
    assert.ok(record.revokedAt);
  });

  it('allows only one concurrent refresh and revokes the family after the competing replay', async () => {
    const login = await post('/auth/login', { email, password });
    assert.equal(login.status, 200);
    const refreshToken = cookieFrom(login);
    const original = await prisma.refreshToken.findUnique({
      where: { tokenHash: tokenHash(refreshToken) },
    });

    const responses = await Promise.all([
      postCookie('/auth/refresh', refreshToken),
      postCookie('/auth/refresh', refreshToken),
    ]);
    const statuses = responses.map((response) => response.status).sort();
    assert.deepEqual(statuses, [200, 401]);

    const rejected = responses.find((response) => response.status === 401);
    assert.equal((await rejected.json()).error.code, 'REFRESH_TOKEN_REUSE');
    const family = await prisma.refreshToken.findMany({
      where: { familyId: original.familyId },
    });
    assert.ok(family.length >= 2);
    assert.ok(family.every((record) => record.revokedAt), 'concurrent reuse must revoke every token in the family');
  });

  it('rejects refresh and logout requests without an allowed Origin and leaves sessions unchanged', async () => {
    const login = await post('/auth/login', { email, password });
    assert.equal(login.status, 200);
    const refreshToken = cookieFrom(login);
    const hash = tokenHash(refreshToken);

    for (const origin of ['https://attacker.example', undefined]) {
      const refresh = await postCookieWithOrigin('/auth/refresh', refreshToken, origin);
      assert.equal(refresh.status, 403);
      assert.equal((await refresh.json()).error.code, 'ORIGIN_NOT_ALLOWED');
      const logout = await postCookieWithOrigin('/auth/logout', refreshToken, origin);
      assert.equal(logout.status, 403);
      assert.equal((await logout.json()).error.code, 'ORIGIN_NOT_ALLOWED');
    }

    const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hash } });
    assert.equal(record.revokedAt, null, 'blocked cross-origin requests must not mutate the session');
  });

  it('blocks suspended accounts from login, profile access and refresh, revoking active sessions', async () => {
    const login = await post('/auth/login', { email, password });
    assert.equal(login.status, 200);
    const accessToken = (await login.json()).data.token;
    const refreshToken = cookieFrom(login);
    const hash = tokenHash(refreshToken);

    await prisma.user.update({ where: { id: user.id }, data: { isActive: false, disabledAt: new Date() } });
    try {
      const disabledLogin = await post('/auth/login', { email, password });
      assert.equal(disabledLogin.status, 401);
      assert.equal((await disabledLogin.json()).error.code, 'AUTH_FAILED');

      const profile = await get('/auth/me', accessToken);
      assert.equal(profile.status, 401);

      const refresh = await postCookie('/auth/refresh', refreshToken);
      assert.equal(refresh.status, 401);
      assert.equal((await refresh.json()).error.code, 'ACCOUNT_DISABLED');
      const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hash } });
      assert.ok(record.revokedAt, 'suspension must revoke the presented refresh session');
    } finally {
      await prisma.user.update({ where: { id: user.id }, data: { isActive: true, disabledAt: null } });
    }
  });


  it('prevents an administrator from revoking a role beyond their permission scope', async () => {
    const login = await post('/auth/login', { email: adminEmail, password: adminPassword });
    assert.equal(login.status, 200);
    const accessToken = (await login.json()).data.token;
    const response = await fetch(`${baseUrl}/users/${user.id}/roles/${restrictedRole.id}`, {
      method: 'DELETE', headers: { authorization: `Bearer ${accessToken}` },
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, 'ROLE_SCOPE_FORBIDDEN');
    const assignment = await prisma.userRole.findFirst({ where: { userId: user.id, roleId: restrictedRole.id } });
    assert.ok(assignment, 'the protected role assignment must remain intact');
  });

  it('allows scoped administrators to reset passwords and revokes all refresh sessions', async () => {
    const login = await post('/auth/login', { email: adminEmail, password: adminPassword });
    assert.equal(login.status, 200);
    const accessToken = (await login.json()).data.token;
    const targetLogin = await post('/auth/login', { email, password });
    assert.equal(targetLogin.status, 200);
    const refreshToken = cookieFrom(targetLogin);
    const hash = tokenHash(refreshToken);
    const nextPassword = 'new-test-password-at-least-12-chars';

    const response = await fetch(`${baseUrl}/users/${user.id}/password`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ password: nextPassword }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { id: user.id, email, sessionsRevoked: true });

    const oldSession = await prisma.refreshToken.findUnique({ where: { tokenHash: hash } });
    assert.ok(oldSession.revokedAt, 'password reset must revoke existing refresh sessions');
    const oldPasswordLogin = await post('/auth/login', { email, password });
    assert.equal(oldPasswordLogin.status, 401);
    const newPasswordLogin = await post('/auth/login', { email, password: nextPassword });
    assert.equal(newPasswordLogin.status, 200);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(password, 4) } });
  });

  it('rejects malformed refresh-token input', async () => {
    const response = await postCookie('/auth/refresh', 'short');
    assert.equal(response.status, 400);
  });
});
