import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runBacktest } from './engine.js';

describe('Backtest Engine', () => {
  const sampleSnapshots = [
    { created_at: '2026-03-01T09:30:00Z', spot_price: 24000, oi_pcr: 1.1 },
    { created_at: '2026-03-01T09:45:00Z', spot_price: 23950, oi_pcr: 1.35 }, // Buy trigger (> 1.3)
    { created_at: '2026-03-01T10:00:00Z', spot_price: 24100, oi_pcr: 1.2 },
    { created_at: '2026-03-01T10:15:00Z', spot_price: 24250, oi_pcr: 0.95 }, // Exit trigger (< 1.0)
    { created_at: '2026-03-01T10:30:00Z', spot_price: 24300, oi_pcr: 1.4 }, // Buy trigger (> 1.3)
    { created_at: '2026-03-01T10:45:00Z', spot_price: 24150, oi_pcr: 0.9 }, // Exit trigger (< 1.0)
  ];

  it('executes LONG entry/exit rules and computes win rate, return, and drawdown', () => {
    const result = runBacktest(sampleSnapshots, {
      direction: 'LONG',
      metric: 'oi_pcr',
      entryOperator: 'gt',
      entryThreshold: 1.3,
      exitOperator: 'lt',
      exitThreshold: 1.0,
      initialCapital: 100000,
    });

    assert.equal(result.summary.totalTrades, 2);
    assert.equal(result.summary.winningTrades, 1);
    assert.equal(result.summary.losingTrades, 1);
    assert.equal(result.summary.winRate, 50);
    assert.ok(result.summary.maxDrawdownPct > 0);
    assert.equal(result.trades.length, 2);
    assert.equal(result.trades[0].entrySpot, 23950);
    assert.equal(result.trades[0].exitSpot, 24250);
  });

  it('respects cross_above and stopLossPct', () => {
    const slSnapshots = [
      { created_at: '2026-03-01T09:30:00Z', spot_price: 24000, oi_pcr: 1.1 },
      { created_at: '2026-03-01T09:45:00Z', spot_price: 24000, oi_pcr: 1.35 }, // Cross above 1.3 -> Buy
      { created_at: '2026-03-01T10:00:00Z', spot_price: 23800, oi_pcr: 1.25 }, // -0.83% -> triggers 0.5% SL
      { created_at: '2026-03-01T10:15:00Z', spot_price: 23900, oi_pcr: 0.9 },
    ];
    const result = runBacktest(slSnapshots, {
      direction: 'LONG',
      metric: 'oi_pcr',
      entryOperator: 'cross_above',
      entryThreshold: 1.3,
      exitOperator: 'lt',
      exitThreshold: 0.8,
      stopLossPct: 0.5,
      initialCapital: 100000,
    });

    assert.equal(result.trades.length, 1);
    assert.ok(result.trades[0].exitReason.includes('Stop Loss'));
  });
});
