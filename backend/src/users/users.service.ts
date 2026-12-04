import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export default class UsersService {
  async findAll(branchId?: number | null) {
    const scoped = branchId !== undefined && branchId !== null;
    return prisma.user.findMany({
      // Include unassigned accounts and accounts holding a global, permissionless
      // placeholder role so a branch administrator can complete first assignment.
      // Globally privileged accounts and accounts assigned only elsewhere stay hidden.
      where: scoped ? {
        OR: [
          { roles: { some: { branchId } } },
          { roles: { some: { branchId: null, role: { rolePermission: { none: {} } } } } },
          { roles: { none: {} } },
        ],
      } : undefined,
      select: {
        id: true,
        email: true,
        isActive: true,
        disabledAt: true,
        createdAt: true,
        roles: {
          where: scoped ? { OR: [{ branchId: null }, { branchId }] } : undefined,
          select: {
            id: true,
            roleId: true,
            branchId: true,
            role: { select: { id: true, name: true, description: true } },
            branch: { select: { id: true, name: true, code: true } },
          },
          orderBy: [{ branchId: 'asc' }, { roleId: 'asc' }],
        },
      },
      orderBy: { id: 'asc' },
    });
  }

  async create(email: string, password: string) {
    const hash = await bcrypt.hash(password, 10);
    return prisma.user.create({ data: { email, passwordHash: hash } });
  }

  async accountVisibleInScope(userId: number, branchId: number | null) {
    const user = await prisma.user.findFirst({
      where: { id: userId, ...(branchId === null ? {} : { OR: [{ roles: { some: { branchId } } }, { roles: { some: { branchId: null, role: { rolePermission: { none: {} } } } } }, { roles: { none: {} } }] }) },
      select: { id: true },
    });
    return Boolean(user);
  }

  async setAccountStatus(userId: number, isActive: boolean) {
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: { isActive, disabledAt: isActive ? null : new Date() },
        select: { id: true, email: true, isActive: true, disabledAt: true },
      });
      if (!isActive) {
        await tx.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return user;
    });
  }

  async resetPassword(userId: number, password: string) {
    const hash = await bcrypt.hash(password, 12);
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: { passwordHash: hash },
        select: { id: true, email: true },
      });
      // A password reset invalidates every session, including the current one.
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return user;
    });
  }

  async findByEmail(email: string) {
    return prisma.user.findUnique({ where: { email } });
  }

  async roleHasGrantsOutsideBranch(roleId: number, branchId: number) {
    const grant = await prisma.rolePermission.findFirst({
      where: { roleId, OR: [{ branchId: null }, { branchId: { not: branchId } }] },
      select: { id: true },
    });
    return Boolean(grant);
  }

  async roleGrantsWithinActorPermissions(roleId: number, branchId: number | null, actorPermissions: string[]) {
    const grants = await prisma.rolePermission.findMany({
      where: { roleId },
      select: { branchId: true, permission: { select: { name: true } } },
    });
    // An empty role must not be assignable: Array.every() is true for no elements.
    return grants.length > 0 && grants.every((grant) =>
      grant.branchId === branchId && actorPermissions.includes(grant.permission.name)
    );
  }

  async assignRole(userId: number, roleId: number, branchId: number | null) {
    return prisma.userRole.create({ data: { userId, roleId, branchId } });
  }

  async revokeRole(userId: number, roleId: number, branchId: number | null) {
    return prisma.userRole.deleteMany({ where: { userId, roleId, branchId } });
  }

  async roleAssignmentTargetsExist(userId: number, roleId: number, branchId: number | null) {
    const [user, role, branch] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { id: true } }),
      prisma.role.findUnique({ where: { id: roleId }, select: { id: true } }),
      branchId === null
        ? Promise.resolve(true)
        : prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } }),
    ]);
    return Boolean(user && role && branch);
  }
}
