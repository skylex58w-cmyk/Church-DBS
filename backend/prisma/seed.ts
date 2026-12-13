/*
 * Seeds the RBAC catalogue and an initial administrator.
 * Admin credentials are mandatory environment inputs; no default password is provided.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { body, validationResult } from 'express-validator';

const prisma = new PrismaClient();

async function normalisedAdminEmail(raw: string | undefined): Promise<string> {
  const req = { body: { email: raw?.trim() } };
  await body('email').isEmail().normalizeEmail().run(req as any);
  if (!validationResult(req).isEmpty()) {
    throw new Error('RBAC_DEV_ADMIN_EMAIL must be set to a valid email address');
  }
  return String(req.body.email);
}

async function main() {
  const adminEmail = await normalisedAdminEmail(process.env.RBAC_DEV_ADMIN_EMAIL);
  const adminPassword = process.env.RBAC_DEV_ADMIN_PASSWORD;

  if (!adminEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    throw new Error('RBAC_DEV_ADMIN_EMAIL must be set to a valid email address');
  }
  if (!adminPassword || adminPassword.length < 12 || /^(replace-with|changeme|change-me|your-password)/i.test(adminPassword)) {
    throw new Error('RBAC_DEV_ADMIN_PASSWORD must be set and contain at least 12 characters');
  }

  const permissions = [
    { name: 'members.view', description: 'View members' },
    { name: 'members.create', description: 'Create members' },
    { name: 'members.update', description: 'Update members' },
    { name: 'members.transfer', description: 'Transfer members between authorized branches' },
    { name: 'members.status.update', description: 'Change member status with an audit record' },
    { name: 'attendance.view', description: 'View attendance sessions and records' },
    { name: 'attendance.create', description: 'Create attendance sessions and mark attendance' },
    { name: 'attendance.update', description: 'Update attendance records' },
    { name: 'finance.record', description: 'Record financial transactions' },
    { name: 'finance.approve', description: 'Approve financial transactions' },
    { name: 'reports.export', description: 'Export reports' },
    { name: 'pastoral.view', description: 'Access pastoral records (sensitive)' },
    { name: 'users.manage', description: 'Manage users and roles' },
    { name: 'roles.manage', description: 'Manage roles and role permissions' },
    { name: 'branches.view', description: 'View branches within the administrator’s authorized scope' },
    { name: 'branches.manage', description: 'Create and update branches at global scope' },
  ];

  for (const permission of permissions) {
    await prisma.permission.upsert({
      where: { name: permission.name },
      update: { description: permission.description },
      create: permission,
    });
  }

  const adminRole = await prisma.role.upsert({
    where: { name: 'Super Administrator' },
    update: {},
    create: { name: 'Super Administrator', description: 'Full access to the system' },
  });

  const allPermissions = await prisma.permission.findMany({ select: { id: true } });
  for (const permission of allPermissions) {
    const existingGrant = await prisma.rolePermission.findFirst({
      where: { roleId: adminRole.id, permissionId: permission.id, branchId: null },
      select: { id: true },
    });
    if (!existingGrant) {
      await prisma.rolePermission.create({
        data: { roleId: adminRole.id, permissionId: permission.id },
      });
    }
  }

  // Avoid silently creating a second administrator when an existing address normalises differently.
  const existingUsers = await prisma.user.findMany({ select: { id: true, email: true } });
  for (const existing of existingUsers) {
    if (existing.email !== adminEmail && await normalisedAdminEmail(existing.email) === adminEmail) {
      throw new Error('An existing administrator email normalises to RBAC_DEV_ADMIN_EMAIL. Update the stored email before re-running the seed; no duplicate account was created.');
    }
  }

  const passwordHash = await bcrypt.hash(adminPassword, 12);
  const adminUser = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      fullName: 'System Administrator',
      passwordHash,
    },
  });

  const existingAssignment = await prisma.userRole.findFirst({
    where: { userId: adminUser.id, roleId: adminRole.id, branchId: null },
    select: { id: true },
  });
  if (!existingAssignment) {
    await prisma.userRole.create({
      data: { userId: adminUser.id, roleId: adminRole.id },
    });
  }

  if ((await prisma.branch.count()) === 0) {
    const branchName = (process.env.SEED_DEFAULT_BRANCH_NAME || 'Main Branch').trim();
    const branchCode = (process.env.SEED_DEFAULT_BRANCH_CODE || 'MAIN').trim().toUpperCase();
    await prisma.branch.create({ data: { name: branchName, code: branchCode } });
    console.log('Created default branch: ' + branchName + ' (' + branchCode + ')');
  }

  console.log('RBAC seed completed for configured administrator:', adminEmail);
}

main()
  .catch((error: unknown) => {
    console.error('RBAC seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
