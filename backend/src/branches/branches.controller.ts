import { Router, Request } from 'express';
import { Prisma, PrismaClient } from '@prisma/client';
import { requirePermission } from '../rbac/requirePermission';

const router = Router();
const prisma = new PrismaClient();

interface BranchRequest extends Request {
  user?: { id: number; email: string; branchId: number | null; permissions: string[] };
}

// Global administrators can list all branches. Branch-scoped administrators must
// request their active branch explicitly and are constrained by requirePermission.
router.get('/', requirePermission('branches.view') as any, async (req: BranchRequest, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Administrator context is missing' } });
    }
    if (req.user.branchId !== null) {
      const branch = await prisma.branch.findUnique({
        where: { id: req.user.branchId },
        select: { id: true, name: true, code: true, createdAt: true },
      });
      if (!branch) {
        return res.status(404).json({ success: false, error: { code: 'BRANCH_NOT_FOUND', message: 'Branch was not found' } });
      }
      return res.json({ success: true, data: [branch] });
    }

    const branches = await prisma.branch.findMany({
      select: { id: true, name: true, code: true, createdAt: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return res.json({ success: true, data: branches });
  } catch (error) {
    console.error('Branch listing failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to retrieve branches' } });
  }
});

router.get('/:branchId', requirePermission('branches.view') as any, async (req: BranchRequest, res) => {
  const branchId = Number(req.params.branchId);
  if (!Number.isSafeInteger(branchId) || branchId <= 0) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Branch ID must be a positive integer' } });
  }
  if (!req.user) {
    return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Administrator context is missing' } });
  }
  // A branch administrator may inspect only the branch used to authorize this request.
  if (req.user.branchId !== null && req.user.branchId !== branchId) {
    return res.status(403).json({ success: false, error: { code: 'BRANCH_SCOPE_FORBIDDEN', message: 'You cannot access another branch' } });
  }

  try {
    const branch = await prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, name: true, code: true, createdAt: true },
    });
    if (!branch) {
      return res.status(404).json({ success: false, error: { code: 'BRANCH_NOT_FOUND', message: 'Branch was not found' } });
    }
    return res.json({ success: true, data: branch });
  } catch (error) {
    console.error('Branch lookup failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to retrieve branch' } });
  }
});


function branchInput(value: unknown): { valid: boolean; value?: string | null } {
  if (value === undefined) return { valid: true };
  if (value === null || value === '') return { valid: true, value: null };
  if (typeof value !== 'string') return { valid: false };
  const normalized = value.trim();
  if (!normalized || normalized.length > 80) return { valid: false };
  return { valid: true, value: normalized };
}

function branchNameInput(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized.length > 0 && normalized.length <= 120 ? normalized : null;
}

function globalBranchManager(req: BranchRequest, res: any): boolean {
  if (!req.user) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Administrator context is missing' } });
    return false;
  }
  if (req.user.branchId !== null) {
    res.status(403).json({ success: false, error: { code: 'GLOBAL_SCOPE_REQUIRED', message: 'Branch administration requires global authorization scope' } });
    return false;
  }
  return true;
}

router.post('/', requirePermission('branches.manage') as any, async (req: BranchRequest, res) => {
  if (!globalBranchManager(req, res)) return;
  const name = branchNameInput(req.body?.name);
  const code = branchInput(req.body?.code);
  if (!name || !code.valid) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Branch name is required (1–120 characters); code must be 1–80 characters when supplied' } });
  }
  try {
    const branch = await prisma.branch.create({
      data: { name, ...(code.value !== undefined && code.value !== null ? { code: code.value } : {}) },
      select: { id: true, name: true, code: true, createdAt: true },
    });
    return res.status(201).json({ success: true, data: branch });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ success: false, error: { code: 'BRANCH_CODE_EXISTS', message: 'A branch with this code already exists' } });
    }
    console.error('Branch creation failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to create branch' } });
  }
});

router.patch('/:branchId', requirePermission('branches.manage') as any, async (req: BranchRequest, res) => {
  if (!globalBranchManager(req, res)) return;
  const branchId = Number(req.params.branchId);
  if (!Number.isSafeInteger(branchId) || branchId <= 0) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Branch ID must be a positive integer' } });
  }
  const name = req.body?.name === undefined ? undefined : branchNameInput(req.body.name);
  const code = branchInput(req.body?.code);
  if (req.body?.name !== undefined && name === null) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Branch name must contain 1–120 characters' } });
  }
  if (!code.valid || (name === undefined && code.value === undefined)) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Provide a valid branch name or code to update' } });
  }
  try {
    const existing = await prisma.branch.findUnique({ where: { id: branchId }, select: { id: true } });
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: 'BRANCH_NOT_FOUND', message: 'Branch was not found' } });
    }
    const updateData: Prisma.BranchUpdateInput = {};
    if (typeof name === 'string') updateData.name = name;
    if (code.value !== undefined) updateData.code = code.value;
    const branch = await prisma.branch.update({
      where: { id: branchId },
      data: updateData,
      select: { id: true, name: true, code: true, createdAt: true },
    });
    return res.json({ success: true, data: branch });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ success: false, error: { code: 'BRANCH_CODE_EXISTS', message: 'A branch with this code already exists' } });
    }
    console.error('Branch update failed', error);
    return res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Unable to update branch' } });
  }
});


export default router;
