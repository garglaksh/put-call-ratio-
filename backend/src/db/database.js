import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

export class PcrDatabase {
  constructor(dbPath = config.dbPath) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this._migrate();
  }

  _migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS pcr_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        symbol TEXT NOT NULL,
        expiry TEXT,
        spot_price REAL NOT NULL,
        oi_pcr REAL,
        volume_pcr REAL,
        total_call_oi INTEGER DEFAULT 0,
        total_put_oi INTEGER DEFAULT 0,
        total_call_chg_oi INTEGER DEFAULT 0,
        total_put_chg_oi INTEGER DEFAULT 0,
        india_vix REAL,
        support_strike REAL,
        resistance_strike REAL,
        max_pain_strike REAL,
        sentiment_code TEXT,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_snapshots_symbol_time
        ON pcr_snapshots(symbol, created_at);

      CREATE TABLE IF NOT EXISTS alert_rules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        symbol TEXT NOT NULL,
        metric TEXT NOT NULL DEFAULT 'oi_pcr',
        condition TEXT NOT NULL,
        threshold REAL NOT NULL,
        cooldown_minutes INTEGER NOT NULL DEFAULT 15,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_triggered_at TEXT,
        last_observed_value REAL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS alert_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rule_id INTEGER,
        symbol TEXT NOT NULL,
        metric TEXT NOT NULL,
        observed_value REAL,
        threshold REAL,
        condition TEXT,
        message TEXT NOT NULL,
        status TEXT NOT NULL,
        error_message TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (rule_id) REFERENCES alert_rules(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS last_option_chain_cache (
        symbol TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        india_vix REAL,
        index_meta_json TEXT,
        fetched_at TEXT NOT NULL
      );
    `);
  }

  insertSnapshot(snapshot) {
    const stmt = this.db.prepare(`
      INSERT INTO pcr_snapshots (
        symbol, expiry, spot_price, oi_pcr, volume_pcr,
        total_call_oi, total_put_oi, total_call_chg_oi, total_put_chg_oi,
        india_vix, support_strike, resistance_strike, max_pain_strike,
        sentiment_code, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const createdAt = snapshot.createdAt || new Date().toISOString();
    const result = stmt.run(
      snapshot.symbol,
      snapshot.expiry ?? null,
      snapshot.spotPrice,
      snapshot.oiPcr ?? null,
      snapshot.volumePcr ?? null,
      snapshot.totalCallOI ?? 0,
      snapshot.totalPutOI ?? 0,
      snapshot.totalCallChangeInOI ?? 0,
      snapshot.totalPutChangeInOI ?? 0,
      snapshot.indiaVix ?? null,
      snapshot.supportStrike ?? null,
      snapshot.resistanceStrike ?? null,
      snapshot.maxPainStrike ?? null,
      snapshot.sentimentCode ?? null,
      snapshot.isDemo ? 1 : 0,
      createdAt
    );

    return { id: Number(result.lastInsertRowid), createdAt };
  }

  getLatestSnapshot(symbol, includeDemo = false) {
    const demoClause = includeDemo ? '' : 'AND is_demo = 0';
    return (
      this.db
        .prepare(
          `SELECT * FROM pcr_snapshots WHERE symbol = ? ${demoClause} ORDER BY created_at DESC, id DESC LIMIT 1`
        )
        .get(symbol.toUpperCase()) || null
    );
  }

  getPreviousSnapshotBefore(symbol, minutesAgo = 60, includeDemo = false) {
    const cutoff = new Date(Date.now() - minutesAgo * 60 * 1000).toISOString();
    const demoClause = includeDemo ? '' : 'AND is_demo = 0';
    return (
      this.db
        .prepare(
          `SELECT * FROM pcr_snapshots
           WHERE symbol = ? AND created_at >= ? ${demoClause}
           ORDER BY created_at ASC, id ASC LIMIT 1`
        )
        .get(symbol.toUpperCase(), cutoff) || null
    );
  }

  getSnapshots({ symbol, from = null, to = null, limit = 500, includeDemo = true } = {}) {
    const clauses = ['symbol = ?'];
    const params = [symbol.toUpperCase()];

    if (from) {
      clauses.push('created_at >= ?');
      params.push(from);
    }
    if (to) {
      clauses.push('created_at <= ?');
      params.push(to);
    }
    if (!includeDemo) {
      clauses.push('is_demo = 0');
    }

    params.push(Math.min(Math.max(Number(limit) || 500, 1), 5000));

    const rows = this.db
      .prepare(
        `SELECT * FROM pcr_snapshots
         WHERE ${clauses.join(' AND ')}
         ORDER BY created_at ASC, id ASC
         LIMIT ?`
      )
      .all(...params);

    return rows;
  }

  clearDemoSnapshots(symbol = null) {
    if (symbol) {
      const res = this.db
        .prepare('DELETE FROM pcr_snapshots WHERE is_demo = 1 AND symbol = ?')
        .run(symbol.toUpperCase());
      return res.changes;
    }
    const res = this.db.prepare('DELETE FROM pcr_snapshots WHERE is_demo = 1').run();
    return res.changes;
  }

  // --- Alert Rules ---
  listAlertRules() {
    return this.db.prepare('SELECT * FROM alert_rules ORDER BY id DESC').all();
  }

  getAlertRule(id) {
    return this.db.prepare('SELECT * FROM alert_rules WHERE id = ?').get(id) || null;
  }

  createAlertRule({ symbol, metric = 'oi_pcr', condition, threshold, cooldownMinutes = 15, enabled = true }) {
    const createdAt = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO alert_rules (symbol, metric, condition, threshold, cooldown_minutes, enabled, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        symbol.toUpperCase(),
        metric,
        condition,
        Number(threshold),
        Number(cooldownMinutes) || 15,
        enabled ? 1 : 0,
        createdAt
      );
    return this.getAlertRule(Number(res.lastInsertRowid));
  }

  updateAlertRule(id, patch) {
    const existing = this.getAlertRule(id);
    if (!existing) return null;

    const next = {
      symbol: (patch.symbol ?? existing.symbol).toUpperCase(),
      metric: patch.metric ?? existing.metric,
      condition: patch.condition ?? existing.condition,
      threshold: patch.threshold !== undefined ? Number(patch.threshold) : existing.threshold,
      cooldown_minutes:
        patch.cooldownMinutes !== undefined
          ? Number(patch.cooldownMinutes)
          : existing.cooldown_minutes,
      enabled: patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : existing.enabled,
    };

    this.db
      .prepare(
        `UPDATE alert_rules
         SET symbol = ?, metric = ?, condition = ?, threshold = ?, cooldown_minutes = ?, enabled = ?
         WHERE id = ?`
      )
      .run(
        next.symbol,
        next.metric,
        next.condition,
        next.threshold,
        next.cooldown_minutes,
        next.enabled,
        id
      );

    return this.getAlertRule(id);
  }

  updateAlertObservation(id, observedValue, triggeredAt = null) {
    if (triggeredAt) {
      this.db
        .prepare(
          'UPDATE alert_rules SET last_observed_value = ?, last_triggered_at = ? WHERE id = ?'
        )
        .run(observedValue, triggeredAt, id);
    } else {
      this.db
        .prepare('UPDATE alert_rules SET last_observed_value = ? WHERE id = ?')
        .run(observedValue, id);
    }
  }

  deleteAlertRule(id) {
    const res = this.db.prepare('DELETE FROM alert_rules WHERE id = ?').run(id);
    return res.changes > 0;
  }

  insertAlertLog({ ruleId = null, symbol, metric, observedValue, threshold, condition, message, status, errorMessage = null }) {
    const createdAt = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO alert_logs (rule_id, symbol, metric, observed_value, threshold, condition, message, status, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        ruleId,
        symbol,
        metric,
        observedValue,
        threshold,
        condition,
        message,
        status,
        errorMessage,
        createdAt
      );
    return Number(res.lastInsertRowid);
  }

  listAlertLogs(limit = 50) {
    return this.db
      .prepare('SELECT * FROM alert_logs ORDER BY id DESC LIMIT ?')
      .all(Math.min(Math.max(Number(limit) || 50, 1), 200));
  }

  // --- Persistent Last Option Chain Cache (survives market close & restarts) ---
  saveLastOptionChain({ symbol, source, raw, indiaVix = null, indexMeta = null, fetchedAt }) {
    this.db
      .prepare(
        `INSERT INTO last_option_chain_cache (symbol, source, payload_json, india_vix, index_meta_json, fetched_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(symbol) DO UPDATE SET
           source = excluded.source,
           payload_json = excluded.payload_json,
           india_vix = excluded.india_vix,
           index_meta_json = excluded.index_meta_json,
           fetched_at = excluded.fetched_at`
      )
      .run(
        symbol.toUpperCase(),
        source,
        JSON.stringify(raw),
        indiaVix ?? null,
        indexMeta ? JSON.stringify(indexMeta) : null,
        fetchedAt || new Date().toISOString()
      );
  }

  getLastOptionChain(symbol) {
    const row = this.db
      .prepare('SELECT * FROM last_option_chain_cache WHERE symbol = ?')
      .get(symbol.toUpperCase());

    if (!row) return null;
    try {
      return {
        symbol: row.symbol,
        source: row.source,
        raw: JSON.parse(row.payload_json),
        indiaVix: row.india_vix !== null ? Number(row.india_vix) : null,
        indexMeta: row.index_meta_json ? JSON.parse(row.index_meta_json) : null,
        fetchedAt: row.fetched_at,
      };
    } catch {
      return null;
    }
  }

  close() {
    this.db.close();
  }
}

export const db = new PcrDatabase();
