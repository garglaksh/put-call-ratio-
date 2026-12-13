import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { apiRouter } from './routes/api.js';
import { snapshotScheduler } from './scheduler/snapshotScheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

const corsOrigins =
  config.corsOrigin === '*'
    ? true
    : config.corsOrigin
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

app.use(cors({ origin: corsOrigins }));
app.use(express.json());

app.use('/api', apiRouter);

// Serve built frontend in production if present
const frontendDist = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

app.listen(config.port, () => {
  console.log(
    `[PCR Signal Dashboard] Backend listening on http://localhost:${config.port} (source=${config.dataSource}, cacheTTL=${config.cacheTtlMs}ms)`
  );
  snapshotScheduler.start();
});
