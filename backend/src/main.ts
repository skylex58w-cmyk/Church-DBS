import express, { NextFunction, Request, Response } from 'express';
import { createServer } from 'http';
import { appRouter } from './routes';
import { registerAdminRoutes } from './routes/registerAdminRoutes';
import { allowedOrigins as configuredOrigins, jwtSecret } from './config';
import { prisma } from './lib/prisma';

// Fail fast when JWT_SECRET is missing, too short, or still an example placeholder.
try {
  jwtSecret();
} catch (error) {
  throw new Error('Startup blocked: ' + (error instanceof Error ? error.message : String(error)));
}

const app = express();
app.disable('x-powered-by');

const trustProxy = process.env.TRUST_PROXY?.trim();
if (trustProxy) {
  app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);
}

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

const allowedOrigins = configuredOrigins();
app.use((req, res, next) => {
  const origin = req.get('origin');
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,X-Branch-Id');
  }
  if (req.method === 'OPTIONS') {
    if (!origin || !allowedOrigins.includes(origin)) return res.status(403).end();
    return res.status(204).end();
  }
  return next();
});

app.use(express.json({ limit: '1mb' }));
app.use('/api/v1', appRouter);
registerAdminRoutes(app);

app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: 'Route not found' },
  });
});

app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);
  const type = (err as { type?: string } | null)?.type;
  if (type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' },
    });
  }
  if (type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' },
    });
  }
  console.error('Unhandled request error', err);
  return res.status(500).json({
    success: false,
    error: { code: 'SERVER_ERROR', message: 'Unexpected server error' },
  });
});

const port = Number(process.env.PORT) || 3000;
const server = createServer(app).listen(port, () => {
  console.log('Backend server running on port ' + port);
});

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(signal + ' received, shutting down');
  server.close(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
