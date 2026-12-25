import dotenv from 'dotenv';
dotenv.config();

import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import helmet from 'helmet';
import { createServer as createViteServer } from 'vite';
import { authRouter } from './server/routes/auth.ts';
import { aiRouter } from './server/routes/ai.ts';
import { contentRouter } from './server/routes/content.ts';
import { communityRouter } from './server/routes/community.ts';
import { adminRouter } from './server/routes/admin.ts';
import { rolesRouter } from './server/routes/roles.ts';
import { attachChatWebSocket } from './server/ws/chat.ts';
import { getDb } from './server/db/store.ts';

async function bootstrap() {
  // Initialize persistent database store
  getDb();

  const app = express();
  app.set('trust proxy', 1);

  // Security headers (iframe-compatible for AI Studio preview)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: false,
    })
  );

  app.use(express.json({ limit: '8mb' }));

  // API health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'EduCore-AI', timestamp: new Date().toISOString() });
  });

  // Mount modular REST API routes
  app.use('/api/auth', authRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api', contentRouter);
  app.use('/api', communityRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/roles', rolesRouter);

  // JSON error handler for API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });
  app.use((err: Error, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    console.error('Server error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  });

  const server = http.createServer(app);
  attachChatWebSocket(server);

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`EduCore-AI server running at http://localhost:${port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
