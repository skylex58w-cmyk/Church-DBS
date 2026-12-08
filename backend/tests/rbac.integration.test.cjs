const { after, before, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const express = require('express');
const { requirePermission } = require('../dist/rbac/requirePermission');
const usersRouter = require('../dist/users/users.controller').default;
const adminRouter = require('../dist/routes/admin.permissions').default;
const branchesRouter = require('../dist/branches/branches.controller').default;
const membersRouter = require('../dist/members/members.controller').default;
const attendanceRouter = require('../dist/attendance/attendance.controller').default;
const financeRouter = require('../dist/finance/finance.controller').default;
const dashboardRouter = require('../dist/dashboard/dashboard.controller').default;

const prisma = new PrismaClient();
const secret = 'integration-test-secret-that-is-at-least-32-characters';
process.env.JWT_SECRET = secret;

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const emailGlobal = `global-${suffix}@example.test`;
const emailBranch = `branch-${suffix}@example.test`;
const permissionName = `test.read.${suffix}`;
const manageRolesPermissionName = 'roles.manage';
const manageUsersPermissionName = 'users.manage';
const viewBranchesPermissionName = 'branches.view';
const manageBranchesPermissionName = 'branches.manage';
const memberPermissionNames = ['members.view', 'members.create', 'members.update', 'members.transfer', 'members.status.update'];
const attendancePermissionNames = ['attendance.view', 'attendance.create', 'attendance.update'];
const financePermissionNames = ['finance.record', 'finance.approve'];
let financePermissions = [];
let financeInB;
let financeInA;
let financeWorkflowApproved;
let financeWorkflowRejected;
let attendancePermissions = [];
let attendanceInA;
let attendanceInB;
let memberPermissions = [];
let memberInA;
let memberInB;
let transferDestinationMember;
let targetUser;
let otherBranchUser;
let assignableRole;
let branchAssignableRole;
let roleRevokeActor;
let roleRevokeTarget;
let roleRevokeRole;
let globalGrantRole;
let branchRole;
let elevatedBranchRole;
let elevatedPermission;
let permissionLifecycleRole;
let createdBranch;
let globalUser;
let branchUser;
let branchA;
let branchB;
let server;
let baseUrl;

function tokenFor(user) {
  return jwt.sign({ email: user.email }, secret, {
    subject: String(user.id),
    algorithm: 'HS256',
    expiresIn: '5m',
  });
}

async function get(path, token, extraHeaders = {}) {
  const headers = { ...extraHeaders };
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(`${baseUrl}${path}`, { headers });
}

before(async () => {
  branchA = await prisma.branch.create({ data: { name: `Test Branch A ${suffix}` } });
  branchB = await prisma.branch.create({ data: { name: `Test Branch B ${suffix}` } });
  const permission = await prisma.permission.create({ data: { name: permissionName } });
  const manageRolesPermission = await prisma.permission.upsert({ where: { name: manageRolesPermissionName }, update: {}, create: { name: manageRolesPermissionName } });
  const manageUsersPermission = await prisma.permission.upsert({ where: { name: manageUsersPermissionName }, update: {}, create: { name: manageUsersPermissionName } });
  const viewBranchesPermission = await prisma.permission.upsert({ where: { name: viewBranchesPermissionName }, update: {}, create: { name: viewBranchesPermissionName } });
  const manageBranchesPermission = await prisma.permission.upsert({ where: { name: manageBranchesPermissionName }, update: {}, create: { name: manageBranchesPermissionName } });
  memberPermissions = await Promise.all(memberPermissionNames.map((name) => prisma.permission.upsert({ where: { name }, update: {}, create: { name } })));
  attendancePermissions = await Promise.all(attendancePermissionNames.map((name) => prisma.permission.upsert({ where: { name }, update: {}, create: { name } })));
  financePermissions = await Promise.all(financePermissionNames.map((name) => prisma.permission.upsert({ where: { name }, update: {}, create: { name } })));
  const globalRole = await prisma.role.create({ data: { name: `Global Test Role ${suffix}` } });
  branchRole = await prisma.role.create({ data: { name: `Branch Test Role ${suffix}` } });

  globalUser = await prisma.user.create({
    data: { email: emailGlobal, passwordHash: 'not-used-in-this-test' },
  });
  branchUser = await prisma.user.create({
    data: { email: emailBranch, passwordHash: 'not-used-in-this-test' },
  });
  targetUser = await prisma.user.create({ data: { email: `target-${suffix}@example.test`, passwordHash: 'not-used-in-this-test' } });
  otherBranchUser = await prisma.user.create({ data: { email: `other-branch-${suffix}@example.test`, passwordHash: 'not-used-in-this-test' } });
  await prisma.userRole.create({ data: { userId: otherBranchUser.id, roleId: branchRole.id, branchId: branchB.id } });
  assignableRole = await prisma.role.create({ data: { name: `Assignable Global Role ${suffix}` } });
  branchAssignableRole = await prisma.role.create({ data: { name: `Assignable Branch Role ${suffix}` } });
  await prisma.rolePermission.create({ data: { roleId: assignableRole.id, permissionId: permission.id } });
  await prisma.rolePermission.create({ data: { roleId: branchAssignableRole.id, permissionId: permission.id, branchId: branchA.id } });
  globalGrantRole = await prisma.role.create({ data: { name: `Global Grant Role ${suffix}` } });
  elevatedBranchRole = await prisma.role.create({ data: { name: `Elevated Branch Role ${suffix}` } });
  await prisma.rolePermission.create({ data: { roleId: globalGrantRole.id, permissionId: manageRolesPermission.id } });
  elevatedPermission = await prisma.permission.create({ data: { name: `test.elevated.${suffix}` } });
  await prisma.rolePermission.create({ data: { roleId: elevatedBranchRole.id, permissionId: elevatedPermission.id, branchId: branchA.id } });
  permissionLifecycleRole = await prisma.role.create({ data: { name: `Permission Lifecycle Role ${suffix}` } });
  await prisma.rolePermission.createMany({ data: [
    { roleId: permissionLifecycleRole.id, permissionId: memberPermissions[0].id, branchId: branchA.id },
    { roleId: permissionLifecycleRole.id, permissionId: memberPermissions[0].id, branchId: branchB.id },
    { roleId: permissionLifecycleRole.id, permissionId: memberPermissions[1].id },
  ] });

  await prisma.rolePermission.createMany({ data: [
    { roleId: globalRole.id, permissionId: permission.id },
    { roleId: globalRole.id, permissionId: manageRolesPermission.id },
    { roleId: globalRole.id, permissionId: viewBranchesPermission.id },
    { roleId: globalRole.id, permissionId: manageBranchesPermission.id },
    ...memberPermissions.map((permission) => ({ roleId: globalRole.id, permissionId: permission.id })),
    ...attendancePermissions.map((permission) => ({ roleId: globalRole.id, permissionId: permission.id })),
    ...financePermissions.map((permission) => ({ roleId: globalRole.id, permissionId: permission.id })),
  ] });
  await prisma.userRole.create({
    data: { userId: globalUser.id, roleId: globalRole.id },
  });

  await prisma.rolePermission.createMany({ data: [
    { roleId: branchRole.id, permissionId: permission.id, branchId: branchA.id },
    { roleId: branchRole.id, permissionId: manageRolesPermission.id, branchId: branchA.id },
    { roleId: branchRole.id, permissionId: manageUsersPermission.id, branchId: branchA.id },
    { roleId: branchRole.id, permissionId: viewBranchesPermission.id, branchId: branchA.id },
    { roleId: branchRole.id, permissionId: manageBranchesPermission.id, branchId: branchA.id },
    ...memberPermissions.map((permission) => ({ roleId: branchRole.id, permissionId: permission.id, branchId: branchA.id })),
    ...attendancePermissions.map((permission) => ({ roleId: branchRole.id, permissionId: permission.id, branchId: branchA.id })),
    ...financePermissions.map((permission) => ({ roleId: branchRole.id, permissionId: permission.id, branchId: branchA.id })),
  ] });
  await prisma.userRole.create({
    data: { userId: branchUser.id, roleId: branchRole.id, branchId: branchA.id },
  });

  // Dedicated actor and role keep this revocation test independent of shared fixture mutations.
  roleRevokeActor = await prisma.user.create({ data: { email: `role-revoke-actor-${suffix}@example.test`, passwordHash: 'not-used-in-this-test' } });
  roleRevokeTarget = await prisma.user.create({ data: { email: `role-revoke-target-${suffix}@example.test`, passwordHash: 'not-used-in-this-test' } });
  roleRevokeRole = await prisma.role.create({ data: { name: `Role Revoke Actor ${suffix}` } });
  await prisma.rolePermission.createMany({ data: [
    { roleId: roleRevokeRole.id, permissionId: manageRolesPermission.id, branchId: branchA.id },
    { roleId: roleRevokeRole.id, permissionId: permission.id, branchId: branchA.id },
  ] });
  await prisma.userRole.create({ data: { userId: roleRevokeActor.id, roleId: roleRevokeRole.id, branchId: branchA.id } });
  // The branch-scoped revoke endpoint hides users without a branch-visible assignment.
  // Give the target the exact assignment this test is intended to revoke.
  await prisma.userRole.create({ data: { userId: roleRevokeTarget.id, roleId: roleRevokeRole.id, branchId: branchA.id } });

  memberInA = await prisma.member.create({ data: { branchId: branchA.id, firstName: 'Ada', lastName: 'BranchA' } });
  memberInB = await prisma.member.create({ data: { branchId: branchB.id, firstName: 'Ben', lastName: 'BranchB' } });
  attendanceInA = await prisma.attendanceSession.create({ data: { branchId: branchA.id, title: 'Sunday Service', serviceDate: new Date('2026-11-22') } });
  attendanceInB = await prisma.attendanceSession.create({ data: { branchId: branchB.id, title: 'Sunday Service', serviceDate: new Date('2026-11-22') } });
  financeInB = await prisma.financeTransaction.create({ data: { branchId: branchB.id, type: 'INCOME', category: 'Tithe', amount: '5000.00', transactionDate: new Date('2026-11-22'), recordedById: otherBranchUser.id } });

  const app = express();
  app.use(express.json());
  app.use('/users', usersRouter);
  app.use('/admin', adminRouter);
  app.use('/branches', branchesRouter);
  app.use('/members', membersRouter);
  app.use('/attendance', attendanceRouter);
  app.use('/finance', financeRouter);
  app.use('/dashboard', dashboardRouter);
  app.get('/branches/:branchId/resource', requirePermission(permissionName), (req, res) => {
    res.json({ success: true, branchId: req.user.branchId });
  });
  app.get('/global/resource', requirePermission(permissionName), (_req, res) => {
    res.json({ success: true });
  });
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  // Remove finance rows before users because recorder/approver relations use RESTRICT.
  if (financeInA) await prisma.financeTransaction.delete({ where: { id: financeInA.id } });
  if (financeWorkflowApproved) await prisma.financeTransaction.delete({ where: { id: financeWorkflowApproved.id } });
  if (financeWorkflowRejected) await prisma.financeTransaction.delete({ where: { id: financeWorkflowRejected.id } });
  if (financeInB) await prisma.financeTransaction.delete({ where: { id: financeInB.id } });
  if (memberInA || memberInB) await prisma.memberStatusChange.deleteMany({ where: { memberId: { in: [memberInA?.id, memberInB?.id].filter(Boolean) } } });
  if (memberInA) await prisma.memberTransfer.deleteMany({ where: { OR: [{ sourceMemberId: memberInA.id }, ...(transferDestinationMember ? [{ destinationMemberId: transferDestinationMember.id }] : [])] } });
  if (globalUser) await prisma.user.delete({ where: { id: globalUser.id } });
  if (roleRevokeActor) await prisma.user.delete({ where: { id: roleRevokeActor.id } });
  if (roleRevokeTarget) await prisma.user.delete({ where: { id: roleRevokeTarget.id } });
  if (branchUser) await prisma.user.delete({ where: { id: branchUser.id } });
  if (targetUser) await prisma.user.delete({ where: { id: targetUser.id } });
  if (otherBranchUser) await prisma.user.delete({ where: { id: otherBranchUser.id } });
  if (attendanceInA) await prisma.attendanceSession.delete({ where: { id: attendanceInA.id } });
  if (attendanceInB) await prisma.attendanceSession.delete({ where: { id: attendanceInB.id } });
  if (transferDestinationMember) await prisma.member.delete({ where: { id: transferDestinationMember.id } });
  if (memberInA) await prisma.member.delete({ where: { id: memberInA.id } });
  if (memberInB) await prisma.member.delete({ where: { id: memberInB.id } });
  if (assignableRole) await prisma.role.delete({ where: { id: assignableRole.id } });
  if (branchAssignableRole) await prisma.role.delete({ where: { id: branchAssignableRole.id } });
  if (roleRevokeRole) await prisma.role.delete({ where: { id: roleRevokeRole.id } });
  if (globalGrantRole) await prisma.role.delete({ where: { id: globalGrantRole.id } });
  if (elevatedBranchRole) await prisma.role.delete({ where: { id: elevatedBranchRole.id } });
  if (permissionLifecycleRole) await prisma.role.delete({ where: { id: permissionLifecycleRole.id } });
  await prisma.permission.deleteMany({ where: { name: `test.elevated.${suffix}` } });
  await prisma.role.deleteMany({ where: { name: { in: [`Global Test Role ${suffix}`, `Branch Test Role ${suffix}`] } } });
  await prisma.permission.deleteMany({ where: { name: permissionName } });
  await prisma.permission.deleteMany({ where: { name: { in: [...memberPermissionNames, ...attendancePermissionNames, ...financePermissionNames] } } });
  // Keep the shared roles.manage permission because the seed catalogue may own it.
  if (createdBranch) await prisma.branch.delete({ where: { id: createdBranch.id } });
  if (branchA) await prisma.branch.delete({ where: { id: branchA.id } });
  if (branchB) await prisma.branch.delete({ where: { id: branchB.id } });
  await prisma.$disconnect();
});


describe('branch directory visibility', () => {
  it('limits a branch-scoped administrator to the active branch and lets global administrators list all branches', async () => {
    const branchResponse = await get('/branches', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(branchResponse.status, 200);
    const branchBody = await branchResponse.json();
    assert.deepEqual(branchBody.data.map((branch) => branch.id), [branchA.id]);

    const globalResponse = await get('/branches', tokenFor(globalUser));
    assert.equal(globalResponse.status, 200);
    const globalBody = await globalResponse.json();
    const visibleIds = globalBody.data.map((branch) => branch.id);
    assert.ok(visibleIds.includes(branchA.id));
    assert.ok(visibleIds.includes(branchB.id));

    const ownBranch = await get(`/branches/${branchA.id}`, tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(ownBranch.status, 200);
    const crossBranch = await get(`/branches/${branchB.id}`, tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(crossBranch.status, 403);

    const globalLookup = await get(`/branches/${branchB.id}`, tokenFor(globalUser));
    assert.equal(globalLookup.status, 200);
  });
});

describe('global branch administration', () => {
  it('allows a global branch manager to create a branch and update its details', async () => {
    const created = await fetch(`${baseUrl}/branches`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: `New Test Branch ${suffix}`, code: `NEW-${suffix.slice(-8)}` }),
    });
    assert.equal(created.status, 201);
    const createdBody = await created.json();
    createdBranch = createdBody.data;
    assert.equal(createdBranch.name, `New Test Branch ${suffix}`);

    const updated = await fetch(`${baseUrl}/branches/${createdBranch.id}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: `Renamed Test Branch ${suffix}`, code: null }),
    });
    assert.equal(updated.status, 200);
    const updatedBody = await updated.json();
    assert.equal(updatedBody.data.name, `Renamed Test Branch ${suffix}`);
    assert.equal(updatedBody.data.code, null);
  });

  it('rejects branch creation by a branch-scoped administrator', async () => {
    const response = await fetch(`${baseUrl}/branches`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokenFor(branchUser)}`,
        'content-type': 'application/json',
        'x-branch-id': String(branchA.id),
      },
      body: JSON.stringify({ name: `Unauthorized Branch ${suffix}` }),
    });
    assert.equal(response.status, 403);
  });

  it('rejects branch updates from branch-scoped authorization context even with branches.manage', async () => {
    const response = await fetch(`${baseUrl}/branches/${branchA.id}`, {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${tokenFor(branchUser)}`,
        'content-type': 'application/json',
        'x-branch-id': String(branchA.id),
      },
      body: JSON.stringify({ name: `Attempted Rename ${suffix}` }),
    });
    assert.equal(response.status, 403);
    const unchanged = await prisma.branch.findUnique({ where: { id: branchA.id }, select: { name: true } });
    assert.equal(unchanged.name, `Test Branch A ${suffix}`);
  });

  it('validates branch creation fields and rejects duplicate branch codes', async () => {
    const invalid = await fetch(`${baseUrl}/branches`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: '   ' }),
    });
    assert.equal(invalid.status, 400);

    const code = `DUP-${suffix}`;
    const first = await fetch(`${baseUrl}/branches`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: `First Code Branch ${suffix}`, code }),
    });
    assert.equal(first.status, 201);
    const firstBody = await first.json();
    const duplicate = await fetch(`${baseUrl}/branches`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: `Duplicate Code Branch ${suffix}`, code }),
    });
    assert.equal(duplicate.status, 409);
    await prisma.branch.delete({ where: { id: firstBody.data.id } });
  });});

describe('requirePermission PostgreSQL integration', () => {

  it('generates a date-range attendance report scoped to the active branch', async () => {
    const reportFixture = await prisma.attendanceRecord.create({ data: { sessionId: attendanceInA.id, memberId: memberInA.id, status: 'PRESENT' } });
    const response = await get('/attendance/report?from=2026-11-22&to=2026-11-22', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.from, '2026-11-22');
    assert.equal(body.data.to, '2026-11-22');
    assert.equal(body.data.totalSessions, 1);
    assert.equal(body.data.totalMarked, 1);
    assert.deepEqual(body.data.statusCounts, { PRESENT: 1, ABSENT: 0, LATE: 0, EXCUSED: 0 });
    assert.equal(body.data.sessions.length, 1);
    assert.equal(body.data.sessions[0].id, attendanceInA.id);
    assert.equal(body.data.sessions[0].statusCounts.PRESENT, 1);
    assert.ok(!body.data.sessions.some((session) => session.id === attendanceInB.id));
    await prisma.attendanceRecord.delete({ where: { id: reportFixture.id } });
  });

  it('rejects invalid and reversed attendance report date ranges', async () => {
    const invalid = await get('/attendance/report?from=2026-02-30&to=2026-11-22', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(invalid.status, 400);
    const reversed = await get('/attendance/report?from=2026-11-23&to=2026-11-22', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(reversed.status, 400);
  });


  it('lists only financial transactions belonging to the active branch', async () => {
    const response = await get('/finance', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(!body.data.some((transaction) => transaction.id === financeInB.id));
  });

  it('creates a pending transaction in the active branch and ignores a submitted branchId', async () => {
    const response = await fetch(`${baseUrl}/finance`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'INCOME', category: 'Offering', amount: '1250.50', transactionDate: '2026-11-22', branchId: branchB.id }),
    });
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.data.branchId, branchA.id);
    assert.equal(body.data.status, 'PENDING');
    financeInA = body.data;
  });

  it('prevents a transaction recorder from approving their own transaction', async () => {
    const response = await fetch(`${baseUrl}/finance/${financeInA.id}/decision`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'APPROVE' }),
    });
    assert.equal(response.status, 403);
    const unchanged = await prisma.financeTransaction.findUnique({ where: { id: financeInA.id } });
    assert.equal(unchanged.status, 'PENDING');
  });

  it('does not expose a financial transaction from another branch by ID', async () => {
    const response = await get(`/finance/${financeInB.id}`, tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 404);
  });

  it('allows a separate authorized user to approve a pending transaction', async () => {
    const response = await fetch(`${baseUrl}/finance/${financeInA.id}/decision`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'APPROVE' }),
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.status, 'APPROVED');
    assert.equal(body.data.approvedById, globalUser.id);
  });

  it('returns database-backed finance totals scoped to the active branch', async () => {
    const response = await get('/finance/summary', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.currency, 'NGN');
    assert.equal(body.data.approvedIncomeAmount, '1250.50');
    assert.equal(body.data.approvedExpenseAmount, '0.00');
    assert.equal(body.data.netApprovedAmount, '1250.50');
    assert.equal(body.data.pendingCount, 0);
    assert.equal(body.data.rejectedCount, 0);
    assert.equal(body.data.transactionCount, 1);
  });

  it('generates a date-filtered financial report scoped to the active branch', async () => {
    const response = await get('/finance/report?from=2026-11-22&to=2026-11-22', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.from, '2026-11-22');
    assert.equal(body.data.to, '2026-11-22');
    assert.equal(body.data.approvedIncomeAmount, '1250.50');
    assert.equal(body.data.approvedExpenseAmount, '0.00');
    assert.equal(body.data.netApprovedAmount, '1250.50');
    assert.equal(body.data.transactionCount, 1);
    assert.deepEqual(body.data.categories, [{ type: 'INCOME', category: 'Offering', amount: '1250.50', count: 1 }]);
  });

  it('rejects invalid or reversed financial report date ranges', async () => {
    const invalid = await get('/finance/report?from=2026-02-30&to=2026-11-22', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(invalid.status, 400);
    const reversed = await get('/finance/report?from=2026-11-23&to=2026-11-22', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(reversed.status, 400);
  });


  it('lists only attendance sessions belonging to the active branch', async () => {
    const response = await get('/attendance', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(body.data.some((session) => session.id === attendanceInA.id));
    assert.ok(!body.data.some((session) => session.id === attendanceInB.id));
  });

  it('does not expose an attendance session from another branch by ID', async () => {
    const response = await get(`/attendance/${attendanceInB.id}`, tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 404);
  });

  it('rejects marking attendance for a member from another branch', async () => {
    const response = await fetch(`${baseUrl}/attendance/${attendanceInA.id}/records`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ records: [{ memberId: memberInB.id, status: 'PRESENT' }] }),
    });
    assert.equal(response.status, 400);
    const count = await prisma.attendanceRecord.count({ where: { sessionId: attendanceInA.id } });
    assert.equal(count, 0);
  });

  it('records attendance for a member in the session branch', async () => {
    const response = await fetch(`${baseUrl}/attendance/${attendanceInA.id}/records`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ records: [{ memberId: memberInA.id, status: 'PRESENT' }] }),
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data[0].memberId, memberInA.id);
    assert.equal(body.data[0].status, 'PRESENT');
  });

  it('returns branch-scoped dashboard statistics and latest attendance', async () => {
    const response = await get('/dashboard/summary', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.members.total, 1);
    assert.equal(body.data.members.active, 1);
    assert.equal(body.data.members.inactive, 0);
    assert.ok(body.data.members.newThisMonth >= 0);
    assert.equal(body.data.attendance.latestService.id, attendanceInA.id);
    assert.equal(body.data.attendance.latestService.totalMarked, 1);
    assert.equal(body.data.attendance.latestService.present, 1);
    assert.equal(body.data.attendance.latestService.absent, 0);
  });

  it('returns six-month member growth and attendance trends for the active branch', async () => {
    const response = await get('/dashboard/trends', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.months.length, 6);
    assert.equal(body.data.attendanceIncluded, true);
    const memberMonth = new Date(memberInA.createdAt).toISOString().slice(0, 7);
    const memberTrend = body.data.months.find((item) => item.month === memberMonth);
    assert.ok(memberTrend);
    assert.equal(memberTrend.newMembers, 1);
    assert.equal(memberTrend.cumulativeMembers, 1);

    // Attendance fixture deliberately uses a historical service date. Assert
    // against that month rather than assuming it falls in the current month.
    const attendanceMonth = attendanceInA.serviceDate.toISOString().slice(0, 7);
    const attendanceTrend = body.data.months.find((item) => item.month === attendanceMonth);
    assert.ok(attendanceTrend);
    assert.equal(attendanceTrend.sessions, 1);
    assert.equal(attendanceTrend.present, 1);
    assert.equal(attendanceTrend.absent, 0);
  });


  it('returns membership status totals scoped to the active branch', async () => {
    const response = await get('/members/report', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.total, 1);
    assert.deepEqual(body.data.byStatus, { ACTIVE: 1, INACTIVE: 0, TRANSFERRED: 0, DECEASED: 0 });
    assert.equal(body.data.joinedThisMonth, 0);
    assert.ok(body.data.generatedAt);
  });

  it('exports all members from the active branch only', async () => {
    const response = await get('/members/export', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(body.data.some((member) => member.id === memberInA.id));
    assert.ok(!body.data.some((member) => member.id === memberInB.id));
  });

  it('returns paginated attendance history and totals for a member in the active branch', async () => {
    // Use a dedicated member so earlier attendance fixtures cannot affect the history totals.
    const historyMember = await prisma.member.create({
      data: { branchId: branchA.id, firstName: 'History', lastName: 'Fixture' },
    });
    const historySession = await prisma.attendanceSession.create({
      data: { branchId: branchA.id, title: 'Member history fixture', serviceDate: new Date('2026-11-23') },
    });
    try {
      await prisma.attendanceRecord.create({
        data: { sessionId: historySession.id, memberId: historyMember.id, status: 'LATE' },
      });
      const response = await get(`/members/${historyMember.id}/attendance?page=1&pageSize=10`, tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.data.totalRecords, 1);
      assert.deepEqual(body.data.statusCounts, { PRESENT: 0, ABSENT: 0, LATE: 1, EXCUSED: 0 });
      assert.equal(body.data.records.length, 1);
      assert.equal(body.data.records[0].status, 'LATE');
      assert.equal(body.data.records[0].session.id, historySession.id);
      assert.deepEqual(body.data.pagination, { page: 1, pageSize: 10, totalRecords: 1, totalPages: 1 });
    } finally {
      await prisma.attendanceSession.delete({ where: { id: historySession.id } });
      await prisma.member.delete({ where: { id: historyMember.id } });
    }
  });

  it('does not expose attendance history for a member in another branch', async () => {
    const response = await get(`/members/${memberInB.id}/attendance`, tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 404);
  });

  it('rejects invalid member attendance-history pagination', async () => {
    const response = await get(`/members/${memberInA.id}/attendance?page=0`, tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 400);
  });

  it('returns a member profile only within the active branch', async () => {
    const response = await get(`/members/${memberInA.id}`, tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.id, memberInA.id);
    assert.equal(body.data.branchId, branchA.id);
    assert.equal(body.data.firstName, 'Ada');
  });

  it('lists only members belonging to the active branch', async () => {
    const response = await get('/members', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(body.data.some((member) => member.id === memberInA.id));
    assert.ok(!body.data.some((member) => member.id === memberInB.id));
  });

  it('does not expose a member from another branch by ID', async () => {
    const response = await get(`/members/${memberInB.id}`, tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 404);
  });

  it('creates a member in the active branch regardless of submitted branchId', async () => {
    const response = await fetch(`${baseUrl}/members`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ firstName: 'Grace', lastName: 'Hopper', branchId: branchB.id }),
    });
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.data.branchId, branchA.id);
    await prisma.member.delete({ where: { id: body.data.id } });
  });

  it('prevents updating a member outside the active branch', async () => {
    const response = await fetch(`${baseUrl}/members/${memberInB.id}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ firstName: 'Tampered' }),
    });
    assert.equal(response.status, 404);
    const unchanged = await prisma.member.findUnique({ where: { id: memberInB.id } });
    assert.equal(unchanged.firstName, 'Ben');
  });

  it('lists all branches for a global branch viewer', async () => {
    const response = await get('/branches', tokenFor(globalUser));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(body.data.some((branch) => branch.id === branchA.id));
    assert.ok(body.data.some((branch) => branch.id === branchB.id));
  });

  it('limits a branch-scoped viewer to its active branch', async () => {
    const response = await get('/branches', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.data.map((branch) => branch.id), [branchA.id]);
  });

  it('denies a branch-scoped viewer from reading another branch', async () => {
    const response = await get('/branches', tokenFor(branchUser), { 'x-branch-id': String(branchB.id) });
    assert.equal(response.status, 403);
  });

  it('rejects requests without a bearer token', async () => {
    const response = await get(`/branches/${branchA.id}/resource`);
    assert.equal(response.status, 401);
  });

  it('rejects invalid bearer tokens', async () => {
    const response = await get(`/branches/${branchA.id}/resource`, 'not-a-valid-token');
    assert.equal(response.status, 401);
  });

  it('allows a global role grant in a requested branch', async () => {
    const response = await get(`/branches/${branchB.id}/resource`, tokenFor(globalUser));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, branchId: branchB.id });
  });

  it('allows a branch-scoped grant in its own branch', async () => {
    const response = await get(`/branches/${branchA.id}/resource`, tokenFor(branchUser));
    assert.equal(response.status, 200);
  });

  it('denies a branch-scoped grant in a different branch', async () => {
    const response = await get(`/branches/${branchB.id}/resource`, tokenFor(branchUser));
    assert.equal(response.status, 403);
  });

  it('does not treat branch-scoped access as global access', async () => {
    const response = await get('/global/resource', tokenFor(branchUser));
    assert.equal(response.status, 403);
  });

  it('rejects malformed branch identifiers', async () => {
    const response = await get('/branches/not-a-number/resource', tokenFor(globalUser));
    assert.equal(response.status, 400);
  });

  it('limits a branch administrator user list to active-branch assignments only', async () => {
    const response = await get('/users', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    const ids = body.data.map((user) => user.id);
    assert.ok(ids.includes(branchUser.id));
    // Newly created accounts have no role yet; branch administrators must be
    // able to see them so they can make the first scoped role assignment.
    assert.ok(ids.includes(targetUser.id));
    assert.ok(!ids.includes(otherBranchUser.id));
    assert.ok(!ids.includes(globalUser.id));
    const unassigned = body.data.find((user) => user.id === targetUser.id);
    assert.deepEqual(unassigned.roles, []);
    const assigned = body.data.find((user) => user.id === branchUser.id);
    assert.ok(assigned.roles.some((assignment) => assignment.branchId === branchA.id));
  });

  it('limits a branch administrator role list to global and active-branch grants', async () => {
    const crossScopeRole = await prisma.role.create({ data: { name: `Cross Scope Role ${suffix}` } });
    await prisma.rolePermission.createMany({ data: [
      { roleId: crossScopeRole.id, permissionId: memberPermissions[0].id, branchId: branchA.id },
      { roleId: crossScopeRole.id, permissionId: memberPermissions[0].id, branchId: branchB.id },
    ] });
    try {
      const response = await get('/admin/roles', tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
      assert.equal(response.status, 200, `role-list response: ${await response.clone().text()}`);
      const body = await response.json();
      const names = body.data.map((role) => role.name);
      assert.ok(names.includes(`Branch Test Role ${suffix}`));
      const branchRoleResult = body.data.find((role) => role.name === `Branch Test Role ${suffix}`);
      assert.equal(branchRoleResult.assignable, true);
      const crossScopeResult = body.data.find((role) => role.id === crossScopeRole.id);
      assert.equal(crossScopeResult.assignable, false);
      const globalOnlyRole = body.data.find((role) => role.id === globalGrantRole.id);
      assert.ok(globalOnlyRole, 'roles with inherited global grants should be visible');
      assert.equal(globalOnlyRole.assignable, false, 'branch administrators cannot assign a role containing a global grant');
      const seededGlobalRole = body.data.find((role) => role.name === `Global Test Role ${suffix}`);
      assert.ok(seededGlobalRole, 'global roles should remain visible for permission review');
      assert.equal(seededGlobalRole.assignable, false);
      for (const role of body.data) {
        for (const grant of role.rolePermission) {
          assert.ok(grant.branchId === null || grant.branchId === branchA.id);
        }
      }
    } finally {
      await prisma.role.delete({ where: { id: crossScopeRole.id } });
    }
  });


  it('prevents a branch administrator from revoking a permission grant in another branch', async () => {
    const response = await fetch(`${baseUrl}/admin/roles/${permissionLifecycleRole.id}/permissions/${memberPermissions[0].id}?branchId=${branchB.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id) },
    });
    assert.equal(response.status, 403);
    assert.ok(await prisma.rolePermission.findFirst({
      where: { roleId: permissionLifecycleRole.id, permissionId: memberPermissions[0].id, branchId: branchB.id },
    }));
  });

  it('prevents a branch administrator from revoking a global permission grant', async () => {
    const response = await fetch(`${baseUrl}/admin/roles/${permissionLifecycleRole.id}/permissions/${memberPermissions[1].id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id) },
    });
    assert.equal(response.status, 403);
    assert.ok(await prisma.rolePermission.findFirst({
      where: { roleId: permissionLifecycleRole.id, permissionId: memberPermissions[1].id, branchId: null },
    }));
  });

  it('revokes a permission grant within the administrator branch scope', async () => {
    const response = await fetch(`${baseUrl}/admin/roles/${permissionLifecycleRole.id}/permissions/${memberPermissions[0].id}?branchId=${branchA.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id) },
    });
    assert.equal(response.status, 200, `permission-revoke response: ${await response.clone().text()}`);
    const body = await response.json();
    assert.equal(body.data.revoked, true);
    assert.equal(body.data.branchId, branchA.id);
    assert.equal(await prisma.rolePermission.count({
      where: { roleId: permissionLifecycleRole.id, permissionId: memberPermissions[0].id, branchId: branchA.id },
    }), 0);
  });

  it('prevents an administrator from revoking roles.manage from a role assigned to their own account', async () => {
    const rolesManage = await prisma.permission.findUnique({ where: { name: manageRolesPermissionName } });
    const response = await fetch(`${baseUrl}/admin/roles/${branchRole.id}/permissions/${rolesManage.id}?branchId=${branchA.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id) },
    });
    assert.equal(response.status, 409);
    assert.ok(await prisma.rolePermission.findFirst({ where: { roleId: branchRole.id, permissionId: rolesManage.id, branchId: branchA.id } }), 'self-revocation must preserve the permission grant');
  });

  it('allows a global role manager to assign a global role', async () => {
    const response = await fetch(`${baseUrl}/users/${targetUser.id}/roles`, {
      method: 'POST', headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ roleId: assignableRole.id }),
    });
    assert.equal(response.status, 201, `global-role-assignment response: ${await response.clone().text()}`);
    const assignment = await prisma.userRole.findFirst({ where: { userId: targetUser.id, roleId: assignableRole.id, branchId: null } });
    assert.ok(assignment);
  });

  it('allows a branch role manager to assign a role in its own branch', async () => {
    const response = await fetch(`${baseUrl}/users/${targetUser.id}/roles`, {
      method: 'POST', headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ roleId: branchAssignableRole.id, branchId: branchA.id }),
    });
    assert.equal(response.status, 201, `branch-role-assignment response: ${await response.clone().text()}`);
  });

  it('denies a branch role manager from assigning a role with grants in another branch', async () => {
    const response = await fetch(`${baseUrl}/users/${targetUser.id}/roles`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ roleId: permissionLifecycleRole.id, branchId: branchA.id }),
    });
    assert.equal(response.status, 403);
    const assignment = await prisma.userRole.findFirst({
      where: { userId: targetUser.id, roleId: permissionLifecycleRole.id, branchId: branchA.id },
    });
    assert.equal(assignment, null);
  });

  it('denies a branch role manager from assigning a role with global permission grants', async () => {
    const response = await fetch(`${baseUrl}/users/${targetUser.id}/roles`, {
      method: 'POST', headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ roleId: globalGrantRole.id, branchId: branchA.id }),
    });
    assert.equal(response.status, 403);
  });

  it('denies a branch role manager from delegating a branch permission they do not hold', async () => {
    const response = await fetch(`${baseUrl}/users/${targetUser.id}/roles`, {
      method: 'POST', headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ roleId: elevatedBranchRole.id, branchId: branchA.id }),
    });
    assert.equal(response.status, 403);
  });

  it('denies a branch role manager from granting a permission they do not hold', async () => {
    const response = await fetch(`${baseUrl}/admin/roles/${assignableRole.id}/permissions`, {
      method: 'POST', headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ permissionId: elevatedPermission.id, branchId: branchA.id }),
    });
    assert.equal(response.status, 403);
  });

  it('denies a branch role manager from assigning a role to another branch', async () => {
    const response = await fetch(`${baseUrl}/users/${targetUser.id}/roles`, {
      method: 'POST', headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ roleId: assignableRole.id, branchId: branchB.id }),
    });
    assert.equal(response.status, 403);
  });



  it('changes member status through the audited endpoint and exposes status history only in its branch', async () => {
    const inactive = await fetch(`${baseUrl}/members/${memberInB.id}/status`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'x-branch-id': String(branchB.id), 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'INACTIVE', reason: 'Temporarily relocated' }),
    });
    assert.equal(inactive.status, 200);
    const inactiveBody = await inactive.json();
    assert.equal(inactiveBody.data.member.membershipStatus, 'INACTIVE');
    assert.equal(inactiveBody.data.audit.previousStatus, 'ACTIVE');
    assert.equal(inactiveBody.data.audit.newStatus, 'INACTIVE');

    const active = await fetch(`${baseUrl}/members/${memberInB.id}/status`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'x-branch-id': String(branchB.id), 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'ACTIVE', reason: 'Returned to fellowship' }),
    });
    assert.equal(active.status, 200);
    const history = await get(`/members/${memberInB.id}/status-history`, tokenFor(globalUser), { 'x-branch-id': String(branchB.id) });
    assert.equal(history.status, 200);
    const historyBody = await history.json();
    assert.equal(historyBody.data.length, 2);
    assert.equal(historyBody.data[0].previousStatus, 'INACTIVE');
    assert.equal(historyBody.data[0].newStatus, 'ACTIVE');
    const outOfScope = await get(`/members/${memberInB.id}/status-history`, tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(outOfScope.status, 404);
  });

  it('does not permit generic member updates to bypass status auditing', async () => {
    const response = await fetch(`${baseUrl}/members/${memberInB.id}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'x-branch-id': String(branchB.id), 'content-type': 'application/json' },
      body: JSON.stringify({ membershipStatus: 'DECEASED' }),
    });
    assert.equal(response.status, 400);
    const unchanged = await prisma.member.findUnique({ where: { id: memberInB.id } });
    assert.equal(unchanged.membershipStatus, 'ACTIVE');
  });

  it('requires transfer permission in the destination branch', async () => {
    const response = await fetch(`${baseUrl}/members/${memberInA.id}/transfer`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(branchUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ destinationBranchId: branchB.id, reason: 'Relocation' }),
    });
    assert.equal(response.status, 403);
    const unchanged = await prisma.member.findUnique({ where: { id: memberInA.id } });
    assert.equal(unchanged.membershipStatus, 'ACTIVE');
  });

  it('does not allow membership status to be manually set to transferred', async () => {
    const response = await fetch(`${baseUrl}/members/${memberInA.id}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ membershipStatus: 'TRANSFERRED' }),
    });
    assert.equal(response.status, 400);
    const unchanged = await prisma.member.findUnique({ where: { id: memberInA.id } });
    assert.equal(unchanged.membershipStatus, 'ACTIVE');
  });

  it('transfers a member transactionally and records the source and destination', async () => {
    const response = await fetch(`${baseUrl}/members/${memberInA.id}/transfer`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ destinationBranchId: branchB.id, reason: 'Family relocation' }),
    });
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.data.kind, 'SUCCESS');
    assert.equal(body.data.transfer.sourceBranchId, branchA.id);
    assert.equal(body.data.transfer.destinationBranchId, branchB.id);
    assert.equal(body.data.transfer.reason, 'Family relocation');
    assert.equal(body.data.transfer.transferredBy.id, globalUser.id);
    transferDestinationMember = body.data.destinationMember;
    assert.equal(transferDestinationMember.branchId, branchB.id);
    assert.equal(transferDestinationMember.membershipStatus, 'ACTIVE');
    const source = await prisma.member.findUnique({ where: { id: memberInA.id } });
    assert.equal(source.membershipStatus, 'TRANSFERRED');
    const audit = await prisma.memberTransfer.findUnique({ where: { sourceMemberId: memberInA.id } });
    assert.equal(audit.destinationMemberId, transferDestinationMember.id);
    const statusAudit = await prisma.memberStatusChange.findFirst({ where: { memberId: memberInA.id, newStatus: 'TRANSFERRED' } });
    assert.equal(statusAudit.previousStatus, 'ACTIVE');
    assert.equal(statusAudit.changedById, globalUser.id);
  });

  it('keeps the transferred source record read-only', async () => {
    const response = await fetch(`${baseUrl}/members/${memberInA.id}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ firstName: 'Changed after transfer' }),
    });
    assert.equal(response.status, 409);
    const unchanged = await prisma.member.findUnique({ where: { id: memberInA.id } });
    assert.equal(unchanged.firstName, 'Ada');
    assert.equal(unchanged.membershipStatus, 'TRANSFERRED');
  });

  it('returns the branch-scoped transfer report with incoming and outgoing totals', async () => {
    const sourceReport = await get('/members/transfers/report', tokenFor(globalUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(sourceReport.status, 200);
    const sourceBody = await sourceReport.json();
    assert.equal(sourceBody.data.outgoing, 1);
    assert.equal(sourceBody.data.incoming, 0);
    assert.equal(sourceBody.data.records.length, 1);
    assert.deepEqual(sourceBody.data.pagination, { page: 1, pageSize: 25, totalRecords: 1, totalPages: 1 });
    const pagedReport = await get('/members/transfers/report?page=1&pageSize=1', tokenFor(globalUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(pagedReport.status, 200);
    const pagedBody = await pagedReport.json();
    assert.equal(pagedBody.data.records.length, 1);
    assert.equal(pagedBody.data.pagination.pageSize, 1);
    const invalidPage = await get('/members/transfers/report?page=0', tokenFor(globalUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(invalidPage.status, 400);
    const destinationReport = await get('/members/transfers/report', tokenFor(globalUser), { 'x-branch-id': String(branchB.id) });
    assert.equal(destinationReport.status, 200);
    const destinationBody = await destinationReport.json();
    assert.equal(destinationBody.data.incoming, 1);
    assert.equal(destinationBody.data.outgoing, 0);

    const exported = await fetch(`${baseUrl}/members/transfers/report/export`, {
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'x-branch-id': String(branchA.id) },
    });
    assert.equal(exported.status, 200);
    assert.match(exported.headers.get('content-type'), /text\/csv/);
    assert.match(exported.headers.get('content-disposition'), /branch-transfer-report\.csv/);
    const csv = await exported.text();
    assert.match(csv, /Outgoing/);
    assert.match(csv, /Family relocation/);
    assert.doesNotMatch(csv, /branchBOnlyTransferSentinel/);
  });

  it('allows authorized destination-branch users to inspect the transfer history', async () => {
    const response = await get(`/members/${transferDestinationMember.id}/transfers`, tokenFor(globalUser), { 'x-branch-id': String(branchB.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.length, 1);
    assert.equal(body.data[0].destinationMemberId, transferDestinationMember.id);
  });

  it('returns transfer history only through a member in the active branch', async () => {
    const response = await get(`/members/${memberInA.id}/transfers`, tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.length, 1);
    assert.equal(body.data[0].sourceBranch.id, branchA.id);
    assert.equal(body.data[0].destinationBranch.id, branchB.id);
  });

  it('prevents a branch user from reading transfer history for a member in another branch', async () => {
    const response = await get(`/members/${memberInB.id}/transfers`, tokenFor(branchUser), { 'x-branch-id': String(branchA.id) });
    assert.equal(response.status, 404);
  });

  it('does not allow a member to be transferred twice', async () => {
    const response = await fetch(`${baseUrl}/members/${memberInA.id}/transfer`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(globalUser)}`, 'x-branch-id': String(branchA.id), 'content-type': 'application/json' },
      body: JSON.stringify({ destinationBranchId: branchB.id }),
    });
    assert.equal(response.status, 409);
  });

  it('allows revoking an assignment at the same branch scope', async () => {
    const response = await fetch(`${baseUrl}/users/${roleRevokeTarget.id}/roles/${roleRevokeRole.id}?branchId=${branchA.id}`, {
      method: 'DELETE', headers: { authorization: `Bearer ${tokenFor(roleRevokeActor)}`, 'x-branch-id': String(branchA.id) },
    });
    assert.equal(response.status, 200, `branch-role-revoke response: ${await response.clone().text()}`);
    const assignment = await prisma.userRole.findFirst({ where: { userId: roleRevokeTarget.id, roleId: roleRevokeRole.id, branchId: branchA.id } });
    assert.equal(assignment, null);
  });
});


describe('branch finance transaction workflow', () => {
  it('records pending transactions, enforces branch scope and supports approval and rejection', async () => {
    const headers = {
      authorization: `Bearer ${tokenFor(branchUser)}`,
      'x-branch-id': String(branchA.id),
      'content-type': 'application/json',
    };
    const createPayload = {
      type: 'INCOME',
      category: 'Tithes',
      amount: '12500.50',
      transactionDate: '2026-11-30',
      reference: `FIN-${suffix}`,
      branchId: branchB.id,
      recordedById: globalUser.id,
      status: 'APPROVED',
      approvedById: globalUser.id,
    };

    const created = await fetch(`${baseUrl}/finance`, {
      method: 'POST',
      headers,
      body: JSON.stringify(createPayload),
    });
    assert.equal(created.status, 201);
    financeWorkflowApproved = (await created.json()).data;
    assert.equal(financeWorkflowApproved.branchId, branchA.id);
    assert.equal(financeWorkflowApproved.recordedById, branchUser.id);
    assert.equal(financeWorkflowApproved.status, 'PENDING');
    assert.equal(financeWorkflowApproved.approvedById, null);
    assert.equal(Number(financeWorkflowApproved.amount), 12500.5);

    const selfApproval = await fetch(`${baseUrl}/finance/${financeWorkflowApproved.id}/decision`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ decision: 'APPROVE' }),
    });
    assert.equal(selfApproval.status, 403);
    assert.equal((await prisma.financeTransaction.findUnique({ where: { id: financeWorkflowApproved.id } })).status, 'PENDING');

    const approved = await fetch(`${baseUrl}/finance/${financeWorkflowApproved.id}/decision`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokenFor(globalUser)}`,
        'x-branch-id': String(branchA.id),
        'content-type': 'application/json',
      },
      body: JSON.stringify({ decision: 'APPROVE' }),
    });
    assert.equal(approved.status, 200);
    const approvedBody = (await approved.json()).data;
    assert.equal(approvedBody.status, 'APPROVED');
    assert.equal(approvedBody.approvedById, globalUser.id);
    assert.ok(approvedBody.approvedAt);

    const duplicateDecision = await fetch(`${baseUrl}/finance/${financeWorkflowApproved.id}/decision`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokenFor(globalUser)}`,
        'x-branch-id': String(branchA.id),
        'content-type': 'application/json',
      },
      body: JSON.stringify({ decision: 'REJECT', reason: 'Duplicate decision' }),
    });
    assert.equal(duplicateDecision.status, 409);

    const rejectedCreate = await fetch(`${baseUrl}/finance`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...createPayload, type: 'EXPENSE', category: 'Utilities', amount: '2500.00', reference: `EXP-${suffix}` }),
    });
    assert.equal(rejectedCreate.status, 201);
    financeWorkflowRejected = (await rejectedCreate.json()).data;

    const missingReason = await fetch(`${baseUrl}/finance/${financeWorkflowRejected.id}/decision`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokenFor(globalUser)}`,
        'x-branch-id': String(branchA.id),
        'content-type': 'application/json',
      },
      body: JSON.stringify({ decision: 'REJECT', reason: '  ' }),
    });
    assert.equal(missingReason.status, 400);

    const rejected = await fetch(`${baseUrl}/finance/${financeWorkflowRejected.id}/decision`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokenFor(globalUser)}`,
        'x-branch-id': String(branchA.id),
        'content-type': 'application/json',
      },
      body: JSON.stringify({ decision: 'REJECT', reason: 'Receipt is incomplete' }),
    });
    assert.equal(rejected.status, 200);
    const rejectedBody = (await rejected.json()).data;
    assert.equal(rejectedBody.status, 'REJECTED');
    assert.equal(rejectedBody.rejectionReason, 'Receipt is incomplete');
    assert.equal(rejectedBody.approvedById, globalUser.id);

    const outOfBranch = await get(`/finance/${financeWorkflowApproved.id}`, tokenFor(branchUser), { 'x-branch-id': String(branchB.id) });
    assert.equal(outOfBranch.status, 403);

    const invalidAmount = await fetch(`${baseUrl}/finance`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...createPayload, amount: '-10.00' }),
    });
    assert.equal(invalidAmount.status, 400);
  });
});
