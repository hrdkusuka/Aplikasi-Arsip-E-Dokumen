import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { getOrCreateUser } from './src/db/users.ts';
import {
  loadArchiveStateFromDb,
  saveArchiveStateToDb,
} from './src/db/archiveRepository.ts';
import type { AppState } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '25mb' }));

  // Health check endpoint
  app.get('/_healthz', (_req, res) => {
    res.status(200).send('OK');
  });

  // Authenticated PostgreSQL Archive State GET
  app.get('/api/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const email = req.user?.email || `${uid}@user.local`;
      const displayName =
        typeof req.user?.name === 'string' ? req.user.name : null;

      await getOrCreateUser(uid, email, displayName);
      const loaded = await loadArchiveStateFromDb();

      return res.json({
        success: true,
        hasData: loaded.hasData,
        state: loaded.state,
        updatedAt: loaded.updatedAt,
        authUser: {
          uid,
          email,
          displayName,
        },
      });
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : 'Gagal memuat data aplikasi.';
      console.error('GET /api/state failed:', error);
      return res.status(500).json({ error: msg });
    }
  });

  // Authenticated PostgreSQL Archive State PUT
  app.put('/api/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const body = req.body as { state?: AppState } | null;
      if (!body || !body.state || typeof body.state !== 'object') {
        return res.status(400).json({ error: 'Payload state tidak valid.' });
      }

      const email = req.user?.email || `${uid}@user.local`;
      const displayName =
        typeof req.user?.name === 'string' ? req.user.name : null;

      await getOrCreateUser(uid, email, displayName);
      const saved = await saveArchiveStateToDb(body.state, uid);

      return res.json({
        success: true,
        updatedAt: saved.updatedAt,
      });
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : 'Gagal menyimpan data aplikasi.';
      console.error('PUT /api/state failed:', error);
      return res.status(500).json({ error: msg });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve static assets from dist (never cache index.html on mobile browsers)
    app.use(
      express.static(path.join(__dirname, 'dist'), {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );

    // SPA fallback: any route returns dist/index.html with no-cache
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Application server running on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
