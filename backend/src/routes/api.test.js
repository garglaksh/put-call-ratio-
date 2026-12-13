import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { apiRouter } from './api.js';
import { db } from '../db/database.js';

function invokeRouter(app, { method = 'GET', url, body = undefined }) {
  return new Promise((resolve, reject) => {
    const req = Object.assign(
      {
        method,
        url,
        originalUrl: url,
        headers: { 'content-type': 'application/json' },
        body,
        query: {},
        params: {},
        get(name) {
          return this.headers[name.toLowerCase()];
        },
        header(name) {
          return this.headers[name.toLowerCase()];
        },
      },
      {}
    );

    // Populate query string if present
    const qIdx = url.indexOf('?');
    if (qIdx !== -1) {
      const sp = new URLSearchParams(url.slice(qIdx + 1));
      req.query = Object.fromEntries(sp.entries());
    }

    const res = {
      statusCode: 200,
      headers: {},
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader(k, v) {
        this.headers[k.toLowerCase()] = v;
      },
      getHeader(k) {
        return this.headers[k.toLowerCase()];
      },
      json(payload) {
        this.body = payload;
        resolve({ status: this.statusCode, body: payload });
        return this;
      },
      send(payload) {
        this.body = payload;
        resolve({ status: this.statusCode, body: payload });
        return this;
      },
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else resolve({ status: 404, body: { error: 'Not Found' } });
    });
  });
}

describe('Express API Routes', () => {
  const app = express();
  app.use('/api', apiRouter);

  it('GET /api/health returns service status', async () => {
    const res = await invokeRouter(app, { method: 'GET', url: '/api/health' });
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.deepEqual(res.body.supportedSymbols, ['NIFTY', 'BANKNIFTY', 'FINNIFTY']);
  });

  it('GET /api/option-chain validates symbol', async () => {
    const res = await invokeRouter(app, {
      method: 'GET',
      url: '/api/option-chain?symbol=INVALID',
    });
    assert.equal(res.status, 400);
    assert.ok(res.body.error.includes('Invalid symbol'));
  });

  it('POST /api/history/demo-seed, POST /api/backtest, and DELETE cleanup work end-to-end', async () => {
    const seedRes = await invokeRouter(app, {
      method: 'POST',
      url: '/api/history/demo-seed',
      body: { symbol: 'NIFTY' },
    });
    assert.equal(seedRes.status, 200);
    assert.equal(seedRes.body.inserted, 96);

    const btRes = await invokeRouter(app, {
      method: 'POST',
      url: '/api/backtest',
      body: {
        symbol: 'NIFTY',
        entryOperator: 'gt',
        entryThreshold: 1.3,
        exitOperator: 'lt',
        exitThreshold: 1.0,
        includeDemo: true,
      },
    });
    assert.equal(btRes.status, 200);
    assert.equal(btRes.body.usesDemoData, true);
    assert.ok(btRes.body.summary.totalTrades >= 1);

    const cleanRes = await invokeRouter(app, {
      method: 'DELETE',
      url: '/api/history/demo-seed?symbol=NIFTY',
    });
    assert.equal(cleanRes.status, 200);
    assert.equal(cleanRes.body.deleted, 96);
  });

  it('POST/GET/PATCH/DELETE /api/alerts manages alert rules', async () => {
    const created = await invokeRouter(app, {
      method: 'POST',
      url: '/api/alerts',
      body: { symbol: 'NIFTY', metric: 'oi_pcr', condition: 'above', threshold: 1.35 },
    });
    assert.equal(created.status, 201);
    const id = created.body.id;

    const patched = await invokeRouter(app, {
      method: 'PATCH',
      url: `/api/alerts/${id}`,
      body: { enabled: false },
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.enabled, 0);

    const deleted = await invokeRouter(app, {
      method: 'DELETE',
      url: `/api/alerts/${id}`,
    });
    assert.equal(deleted.status, 200);
    assert.equal(deleted.body.ok, true);

    // Ensure test DB connection doesn't hold open handles if needed
    assert.ok(db);
  });
});
