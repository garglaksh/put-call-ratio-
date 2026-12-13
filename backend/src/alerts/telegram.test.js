import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PcrDatabase } from '../db/database.js';
import { evaluateAlertsForMetrics } from './telegram.js';

describe('Telegram Alert Threshold Evaluator', () => {
  it('triggers when PCR crosses above threshold, prevents duplicate triggers until crossing back, and respects cooldown', async () => {
    const memDb = new PcrDatabase(':memory:');
    const sentMessages = [];
    const mockSender = async (text) => {
      sentMessages.push(text);
      return { ok: true, status: 'SENT', error: null };
    };

    memDb.createAlertRule({
      symbol: 'NIFTY',
      metric: 'oi_pcr',
      condition: 'above',
      threshold: 1.3,
      cooldownMinutes: 15,
      enabled: true,
    });

    const baseMetrics = {
      symbol: 'NIFTY',
      spotPrice: 25700,
      support: { strikePrice: 25500 },
      resistance: { strikePrice: 26000 },
      sentiment: { label: 'Strongly Bullish / Oversold' },
    };

    // 1. Below threshold -> should not trigger
    let triggered = await evaluateAlertsForMetrics(
      { ...baseMetrics, oiPcr: 1.15, volumePcr: 1.0 },
      { store: memDb, sender: mockSender }
    );
    assert.equal(triggered.length, 0);
    assert.equal(sentMessages.length, 0);

    // 2. Crosses above 1.30 -> should trigger
    triggered = await evaluateAlertsForMetrics(
      { ...baseMetrics, oiPcr: 1.35, volumePcr: 1.1 },
      { store: memDb, sender: mockSender }
    );
    assert.equal(triggered.length, 1);
    assert.equal(sentMessages.length, 1);
    assert.ok(sentMessages[0].includes('crossed ABOVE'));

    // 3. Stays above 1.30 (1.40) -> should NOT re-trigger (no crossing)
    triggered = await evaluateAlertsForMetrics(
      { ...baseMetrics, oiPcr: 1.4, volumePcr: 1.2 },
      { store: memDb, sender: mockSender }
    );
    assert.equal(triggered.length, 0);
    assert.equal(sentMessages.length, 1);

    // 4. Drops below 1.30 then crosses back above immediately -> cooldown blocks re-trigger
    await evaluateAlertsForMetrics(
      { ...baseMetrics, oiPcr: 1.2, volumePcr: 1.0 },
      { store: memDb, sender: mockSender }
    );
    triggered = await evaluateAlertsForMetrics(
      { ...baseMetrics, oiPcr: 1.34, volumePcr: 1.1 },
      { store: memDb, sender: mockSender }
    );
    assert.equal(triggered.length, 0);
    assert.equal(memDb.listAlertLogs(10).length, 1);

    memDb.close();
  });
});
