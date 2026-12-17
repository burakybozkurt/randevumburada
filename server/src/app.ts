import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { PROJECT_ROOT, UPLOADS_DIR } from './config/env.js';
import { createAdminRouter } from './routes/admin.js';
import { createPublicRouter } from './routes/public.js';
import { attachCookies, csrfProtection, securityHeaders } from './security/middleware.js';

export function createApp(db: DatabaseSync): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(attachCookies);
  app.use(express.json({ limit: '8mb' }));

  // Serve validated uploaded studio/staff images safely
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  app.use(
    '/uploads',
    express.static(UPLOADS_DIR, {
      dotfiles: 'deny',
      index: false,
      maxAge: '7d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    })
  );

  // API endpoints protected with CSRF double-submit & Origin checks
  app.use('/api', csrfProtection);
  app.use('/api', createPublicRouter(db));
  app.use('/api/admin', createAdminRouter(db));

  // Healthcheck
  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Serve built frontend in production (or when dist exists)
  const distDir = path.join(PROJECT_ROOT, 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, { index: 'index.html' }));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Centralized error handler (never leaks stack traces)
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 500;
    const message =
      status === 413
        ? 'Yüklenen dosya boyutu çok büyük.'
        : status < 500 && err instanceof Error
          ? err.message
          : 'Beklenmeyen bir sunucu hatası oluştu.';
    res.status(status).json({ error: message });
  });

  return app;
}
