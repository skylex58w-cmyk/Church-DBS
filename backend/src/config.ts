// Shared environment configuration helpers.
const PLACEHOLDER_SECRET = /^(replace-with|changeme|change-me|your-secret)/i;

export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be configured and contain at least 32 characters');
  }
  if (PLACEHOLDER_SECRET.test(secret)) {
    throw new Error('JWT_SECRET is still an example placeholder; generate a unique secret with: openssl rand -base64 48');
  }
  return secret;
}

export function allowedOrigins(): string[] {
  return (process.env.AUTH_ALLOWED_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean);
}

export function positiveIntEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}
