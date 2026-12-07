import express from 'express';
import { config, SUPPORTED_SYMBOLS } from '../config.js';
import { db } from '../db/database.js';
import {
  computeCombinedSignal,
  computeOptionChainMetrics,
  roundTo,
} from '../pcr/calculator.js';
import { marketDataService } from '../providers/index.js';
import { runBacktest } from '../backtest/engine.js';
import {
  evaluateAlertsForMetrics,
  isTelegramConfigured,
  sendTelegramMessage,
} from '../alerts/telegram.js';
import { snapshotScheduler } from '../scheduler/snapshotScheduler.js';

export const apiRouter = express.Router();

apiRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    timestamp: new Date().toISOString(),
    dataSource: marketDataService.getSourceName(),
    supportedSymbols: SUPPORTED_SYMBOLS,
    cacheTtlMs: config.cacheTtlMs,
    telegramConfigured: isTelegramConfigured(),
    scheduler: snapshotScheduler.getStatus(),
  });
});

/**
 * GET /api/option-chain?symbol=NIFTY&expiry=...&refresh=true
 * Never fabricates live data. Returns stale cached data with stale=true on fetch failure,
 * or 503 with error details when no cached data exists.
 */
apiRouter.get('/option-chain', async (req, res) => {
  try {
    const symbol = String(req.query.symbol || 'NIFTY').toUpperCase();
    if (!SUPPORTED_SYMBOLS.includes(symbol)) {
      return res.status(400).json({
        error: `Invalid symbol "${symbol}". Supported: ${SUPPORTED_SYMBOLS.join(', ')}`,
      });
    }

    const expiry = req.query.expiry ? String(req.query.expiry) : null;
    const forceRefresh = req.query.refresh === 'true';

    const fetchResult = await marketDataService.getOptionChain(symbol, forceRefresh, expiry);

    if (!fetchResult.raw) {
      return res.status(503).json({
        live: false,
        stale: false,
        fromDbCache: false,
        marketOpen: fetchResult.marketOpen,
        source: fetchResult.source,
        fetchedAt: null,
        cacheTtlMs: fetchResult.cacheTtlMs,
        error: fetchResult.error || 'Unable to fetch option chain from upstream provider.',
        data: null,
      });
    }

    const metrics = computeOptionChainMetrics({
      symbol,
      spotPrice: fetchResult.raw.spotPrice,
      expiry,
      expiryDates: fetchResult.raw.expiryDates,
      rows: fetchResult.raw.rows,
    });

    // Determine price trend % from indexMeta or recent SQLite snapshot
    let priceChangePct = fetchResult.indexMeta?.percentChange ?? null;
    if (priceChangePct === null) {
      const prevSnap = db.getPreviousSnapshotBefore(symbol, 120, false);
      if (prevSnap && prevSnap.spot_price > 0) {
        priceChangePct = roundTo(
          ((metrics.spotPrice - prevSnap.spot_price) / prevSnap.spot_price) * 100,
          2
        );
      }
    }

    const combinedSignal = computeCombinedSignal({
      oiPcr: metrics.oiPcr,
      volumePcr: metrics.volumePcr,
      totalCallChangeInOI: metrics.totalCallChangeInOI,
      totalPutChangeInOI: metrics.totalPutChangeInOI,
      indiaVix: fetchResult.indiaVix,
      priceChangePct,
    });

    // Save a snapshot on fresh live fetch if last live snapshot was > 60s ago
    if (fetchResult.live && !fetchResult.cached && !expiry) {
      const latest = db.getLatestSnapshot(symbol, false);
      const latestAgeMs = latest
        ? Date.now() - new Date(latest.created_at).getTime()
        : Infinity;
      if (latestAgeMs >= 60000) {
        db.insertSnapshot({
          symbol,
          expiry: metrics.expiry,
          spotPrice: metrics.spotPrice,
          oiPcr: metrics.oiPcr,
          volumePcr: metrics.volumePcr,
          totalCallOI: metrics.totalCallOI,
          totalPutOI: metrics.totalPutOI,
          totalCallChangeInOI: metrics.totalCallChangeInOI,
          totalPutChangeInOI: metrics.totalPutChangeInOI,
          indiaVix: fetchResult.indiaVix,
          supportStrike: metrics.support?.strikePrice ?? null,
          resistanceStrike: metrics.resistance?.strikePrice ?? null,
          maxPainStrike: metrics.maxPain?.strike ?? null,
          sentimentCode: metrics.sentiment?.code ?? null,
          isDemo: false,
        });
        evaluateAlertsForMetrics(metrics).catch(() => {});
      }
    }

    res.json({
      live: fetchResult.live,
      stale: fetchResult.stale,
      cached: fetchResult.cached,
      fromDbCache: fetchResult.fromDbCache,
      marketOpen: fetchResult.marketOpen,
      source: fetchResult.source,
      fetchedAt: fetchResult.fetchedAt,
      sourceTimestamp: fetchResult.raw.sourceTimestamp,
      cacheAgeMs: fetchResult.cacheAgeMs,
      cacheTtlMs: fetchResult.cacheTtlMs,
      indiaVix: fetchResult.indiaVix,
      priceChangePct,
      error: fetchResult.error,
      data: {
        ...metrics,
        combinedSignal,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/history?symbol=NIFTY&range=1d&includeDemo=true
 */
apiRouter.get('/history', (req, res) => {
  const symbol = String(req.query.symbol || 'NIFTY').toUpperCase();
  if (!SUPPORTED_SYMBOLS.includes(symbol)) {
    return res.status(400).json({ error: `Invalid symbol "${symbol}"` });
  }

  const range = String(req.query.range || 'all').toLowerCase();
  const includeDemo = req.query.includeDemo !== 'false';

  let from = null;
  const now = Date.now();
  if (range === '1h') from = new Date(now - 60 * 60 * 1000).toISOString();
  else if (range === '1d') from = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  else if (range === '1w') from = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  else if (range === '1m') from = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();

  const snapshots = db.getSnapshots({
    symbol,
    from,
    limit: 1500,
    includeDemo,
  });

  res.json({
    symbol,
    range,
    count: snapshots.length,
    hasDemoData: snapshots.some((s) => s.is_demo === 1),
    snapshots,
  });
});

/**
 * POST /api/history/snapshot
 * Trigger an immediate live snapshot run via scheduler.
 */
apiRouter.post('/history/snapshot', async (_req, res) => {
  await snapshotScheduler.runOnce();
  res.json({ ok: true, scheduler: snapshotScheduler.getStatus() });
});

/**
 * POST /api/history/demo-seed
 * Explicitly seeds clearly-labeled sample historical snapshots (is_demo=1)
 * so users can test History & Backtest offline or outside NSE market hours.
 */
apiRouter.post('/history/demo-seed', (req, res) => {
  const symbol = String(req.body?.symbol || 'NIFTY').toUpperCase();
  if (!SUPPORTED_SYMBOLS.includes(symbol)) {
    return res.status(400).json({ error: `Invalid symbol "${symbol}"` });
  }

  db.clearDemoSnapshots(symbol);

  const baseSpot = symbol === 'BANKNIFTY' ? 51800 : symbol === 'FINNIFTY' ? 23600 : 24250;
  const stepPoints = symbol === 'BANKNIFTY' ? 110 : 48;
  const points = 96; // ~8 hours of 5-min bars over recent sessions
  const startTime = Date.now() - points * 5 * 60 * 1000;

  // Deterministic cyclical wave creating realistic oversold (>1.3) & overbought (<0.7) regimes
  for (let i = 0; i < points; i++) {
    const t = i / 8;
    const pcrWave = 1.02 + 0.38 * Math.sin(t) + 0.1 * Math.cos(t * 2.1);
    const oiPcr = roundTo(Math.max(0.52, Math.min(1.58, pcrWave)), 3);
    const volumePcr = roundTo(Math.max(0.5, oiPcr + 0.06 * Math.sin(t * 1.3)), 3);
    // Contrarian price reaction lagging PCR peaks slightly
    const spotOffset = Math.sin(t - 0.7) * stepPoints * 3.2 + (i - points / 2) * (stepPoints * 0.08);
    const spotPrice = roundTo(baseSpot + spotOffset, 2);

    const callOI = Math.round(4500000 + Math.cos(t) * 600000);
    const putOI = Math.round(callOI * oiPcr);
    const sentimentCode =
      oiPcr > 1.3
        ? 'STRONGLY_BULLISH'
        : oiPcr >= 1.0
        ? 'MILDLY_BULLISH'
        : oiPcr >= 0.7
        ? 'NEUTRAL'
        : 'BEARISH';

    db.insertSnapshot({
      symbol,
      expiry: 'SAMPLE-DEMO',
      spotPrice,
      oiPcr,
      volumePcr,
      totalCallOI: callOI,
      totalPutOI: putOI,
      totalCallChangeInOI: Math.round(Math.cos(t) * 200000),
      totalPutChangeInOI: Math.round(Math.sin(t) * 260000),
      indiaVix: roundTo(14.2 - Math.sin(t) * 1.8, 2),
      supportStrike: Math.round((spotPrice - 200) / 100) * 100,
      resistanceStrike: Math.round((spotPrice + 200) / 100) * 100,
      maxPainStrike: Math.round(spotPrice / 100) * 100,
      sentimentCode,
      isDemo: true,
      createdAt: new Date(startTime + i * 5 * 60 * 1000).toISOString(),
    });
  }

  res.json({
    ok: true,
    symbol,
    inserted: points,
    note: 'Inserted sample historical bars (is_demo=1) for Backtest & History evaluation.',
  });
});

apiRouter.delete('/history/demo-seed', (req, res) => {
  const symbol = req.query.symbol ? String(req.query.symbol).toUpperCase() : null;
  const deleted = db.clearDemoSnapshots(symbol);
  res.json({ ok: true, deleted });
});

/**
 * POST /api/backtest
 * Run PCR rule backtest on stored SQLite history.
 */
apiRouter.post('/backtest', (req, res) => {
  const {
    symbol = 'NIFTY',
    direction = 'LONG',
    metric = 'oi_pcr',
    entryOperator = 'gt',
    entryThreshold = 1.3,
    exitOperator = 'lt',
    exitThreshold = 1.0,
    stopLossPct = null,
    takeProfitPct = null,
    initialCapital = 100000,
    includeDemo = true,
    from = null,
    to = null,
  } = req.body || {};

  const cleanSymbol = String(symbol).toUpperCase();
  if (!SUPPORTED_SYMBOLS.includes(cleanSymbol)) {
    return res.status(400).json({ error: `Invalid symbol "${cleanSymbol}"` });
  }

  const snapshots = db.getSnapshots({
    symbol: cleanSymbol,
    from,
    to,
    limit: 5000,
    includeDemo: Boolean(includeDemo),
  });

  const result = runBacktest(snapshots, {
    direction,
    metric,
    entryOperator,
    entryThreshold: Number(entryThreshold),
    exitOperator,
    exitThreshold: Number(exitThreshold),
    stopLossPct: stopLossPct !== null && stopLossPct !== '' ? Number(stopLossPct) : null,
    takeProfitPct: takeProfitPct !== null && takeProfitPct !== '' ? Number(takeProfitPct) : null,
    initialCapital: Number(initialCapital) || 100000,
  });

  res.json({
    symbol: cleanSymbol,
    usesDemoData: snapshots.some((s) => s.is_demo === 1),
    ...result,
  });
});

/**
 * Alerts CRUD + Telegram Test
 */
apiRouter.get('/alerts', (_req, res) => {
  res.json({
    telegramConfigured: isTelegramConfigured(),
    rules: db.listAlertRules(),
    logs: db.listAlertLogs(50),
  });
});

apiRouter.post('/alerts', (req, res) => {
  const { symbol = 'NIFTY', metric = 'oi_pcr', condition = 'above', threshold, cooldownMinutes = 15 } =
    req.body || {};

  const cleanSymbol = String(symbol).toUpperCase();
  if (!SUPPORTED_SYMBOLS.includes(cleanSymbol)) {
    return res.status(400).json({ error: `Invalid symbol "${cleanSymbol}"` });
  }
  if (!['above', 'below'].includes(condition)) {
    return res.status(400).json({ error: 'condition must be "above" or "below"' });
  }
  if (!['oi_pcr', 'volume_pcr'].includes(metric)) {
    return res.status(400).json({ error: 'metric must be "oi_pcr" or "volume_pcr"' });
  }
  const numThreshold = Number(threshold);
  if (!Number.isFinite(numThreshold) || numThreshold <= 0) {
    return res.status(400).json({ error: 'threshold must be a positive number' });
  }

  const created = db.createAlertRule({
    symbol: cleanSymbol,
    metric,
    condition,
    threshold: numThreshold,
    cooldownMinutes: Number(cooldownMinutes) || 15,
    enabled: true,
  });

  res.status(201).json(created);
});

apiRouter.patch('/alerts/:id', (req, res) => {
  const id = Number(req.params.id);
  const updated = db.updateAlertRule(id, req.body || {});
  if (!updated) {
    return res.status(404).json({ error: 'Alert rule not found' });
  }
  res.json(updated);
});

apiRouter.delete('/alerts/:id', (req, res) => {
  const id = Number(req.params.id);
  const deleted = db.deleteAlertRule(id);
  if (!deleted) {
    return res.status(404).json({ error: 'Alert rule not found' });
  }
  res.json({ ok: true });
});

apiRouter.post('/alerts/test', async (_req, res) => {
  const msg =
    '<b>PCR Signal Dashboard — Test Alert</b>\n' +
    'Your Telegram bot connection is working.\n' +
    '<i>Educational tool — not investment advice.</i>';
  const result = await sendTelegramMessage(msg);

  db.insertAlertLog({
    ruleId: null,
    symbol: 'SYSTEM',
    metric: 'test',
    observedValue: null,
    threshold: null,
    condition: 'test',
    message: msg,
    status: result.status,
    errorMessage: result.error,
  });

  if (!result.ok) {
    return res.status(400).json({ ok: false, status: result.status, error: result.error });
  }
  res.json({ ok: true, status: result.status });
});

/**
 * Allow runtime inspection/swapping of data source provider (nse | kite | fyers | upstox).
 */
apiRouter.get('/providers', (_req, res) => {
  res.json({
    active: marketDataService.getSourceName(),
    available: ['nse', 'kite', 'fyers', 'upstox'],
  });
});

apiRouter.post('/providers', (req, res) => {
  const source = String(req.body?.source || '').toLowerCase();
  try {
    marketDataService.setProvider(source);
    res.json({ ok: true, active: marketDataService.getSourceName() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
