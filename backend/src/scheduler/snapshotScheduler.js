import { config, SUPPORTED_SYMBOLS } from '../config.js';
import { db } from '../db/database.js';
import { computeOptionChainMetrics } from '../pcr/calculator.js';
import { marketDataService } from '../providers/index.js';
import { evaluateAlertsForMetrics } from '../alerts/telegram.js';

class SnapshotScheduler {
  constructor() {
    this.timer = null;
    this.isRunning = false;
    this.lastRunAt = null;
    this.lastResults = {};
  }

  async runOnce() {
    if (this.isRunning) return;
    this.isRunning = true;
    const startedAt = new Date().toISOString();

    try {
      for (const symbol of SUPPORTED_SYMBOLS) {
        try {
          const result = await marketDataService.getOptionChain(symbol, true);
          if (!result.live || !result.raw) {
            this.lastResults[symbol] = {
              ok: false,
              at: new Date().toISOString(),
              error: result.error || 'Live fetch unavailable',
            };
            continue;
          }

          const metrics = computeOptionChainMetrics({
            symbol,
            spotPrice: result.raw.spotPrice,
            expiryDates: result.raw.expiryDates,
            rows: result.raw.rows,
          });

          const saved = db.insertSnapshot({
            symbol,
            expiry: metrics.expiry,
            spotPrice: metrics.spotPrice,
            oiPcr: metrics.oiPcr,
            volumePcr: metrics.volumePcr,
            totalCallOI: metrics.totalCallOI,
            totalPutOI: metrics.totalPutOI,
            totalCallChangeInOI: metrics.totalCallChangeInOI,
            totalPutChangeInOI: metrics.totalPutChangeInOI,
            indiaVix: result.indiaVix,
            supportStrike: metrics.support?.strikePrice ?? null,
            resistanceStrike: metrics.resistance?.strikePrice ?? null,
            maxPainStrike: metrics.maxPain?.strike ?? null,
            sentimentCode: metrics.sentiment?.code ?? null,
            isDemo: false,
          });

          await evaluateAlertsForMetrics(metrics);

          this.lastResults[symbol] = {
            ok: true,
            snapshotId: saved.id,
            at: saved.createdAt,
            oiPcr: metrics.oiPcr,
          };
        } catch (err) {
          this.lastResults[symbol] = {
            ok: false,
            at: new Date().toISOString(),
            error: err.message,
          };
        }
      }
      this.lastRunAt = startedAt;
    } finally {
      this.isRunning = false;
    }
  }

  start() {
    if (!config.enableScheduler || this.timer) return;
    // Run an initial capture shortly after boot, then on SNAPSHOT_INTERVAL_MS
    setTimeout(() => {
      this.runOnce().catch(() => {});
    }, 2500);

    this.timer = setInterval(() => {
      this.runOnce().catch(() => {});
    }, config.snapshotIntervalMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getStatus() {
    return {
      enabled: config.enableScheduler,
      intervalMs: config.snapshotIntervalMs,
      isRunning: this.isRunning,
      lastRunAt: this.lastRunAt,
      lastResults: this.lastResults,
    };
  }
}

export const snapshotScheduler = new SnapshotScheduler();
