import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

// Load .env from project root or backend folder if present
dotenv.config({ path: path.join(rootDir, '.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export const SUPPORTED_SYMBOLS = ['NIFTY', 'BANKNIFTY', 'FINNIFTY'];

export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  dataSource: (process.env.DATA_SOURCE || 'nse').toLowerCase(),
  cacheTtlMs: Math.min(Math.max(Number(process.env.CACHE_TTL_MS || 45000), 10000), 120000),
  snapshotIntervalMs: Math.max(Number(process.env.SNAPSHOT_INTERVAL_MS || 180000), 30000),
  enableScheduler: process.env.ENABLE_SCHEDULER !== 'false',
  dbPath: process.env.DB_PATH
    ? path.resolve(path.resolve(__dirname, '..'), process.env.DB_PATH)
    : path.resolve(__dirname, '../data/pcr_dashboard.db'),
  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN || '',
    chatId: process.env.TELEGRAM_CHAT_ID || '',
  },
  brokers: {
    kiteApiKey: process.env.KITE_API_KEY || '',
    kiteAccessToken: process.env.KITE_ACCESS_TOKEN || '',
    fyersAppId: process.env.FYERS_APP_ID || '',
    fyersAccessToken: process.env.FYERS_ACCESS_TOKEN || '',
    upstoxAccessToken: process.env.UPSTOX_ACCESS_TOKEN || '',
  },
};
