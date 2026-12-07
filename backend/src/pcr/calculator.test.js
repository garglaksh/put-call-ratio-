import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getSentimentVerdict,
  computeMaxPain,
  computeOptionChainMetrics,
  computeCombinedSignal,
} from './calculator.js';

describe('PCR Calculator - getSentimentVerdict', () => {
  it('classifies > 1.3 as Strongly Bullish / Oversold', () => {
    assert.equal(getSentimentVerdict(1.31).code, 'STRONGLY_BULLISH');
    assert.equal(getSentimentVerdict(1.65).code, 'STRONGLY_BULLISH');
  });

  it('classifies 1.0 to 1.3 inclusive as Mildly Bullish', () => {
    assert.equal(getSentimentVerdict(1.3).code, 'MILDLY_BULLISH');
    assert.equal(getSentimentVerdict(1.15).code, 'MILDLY_BULLISH');
    assert.equal(getSentimentVerdict(1.0).code, 'MILDLY_BULLISH');
  });

  it('classifies 0.7 to < 1.0 as Neutral', () => {
    assert.equal(getSentimentVerdict(0.99).code, 'NEUTRAL');
    assert.equal(getSentimentVerdict(0.7).code, 'NEUTRAL');
  });

  it('classifies < 0.7 as Bearish / Overbought', () => {
    assert.equal(getSentimentVerdict(0.69).code, 'BEARISH');
    assert.equal(getSentimentVerdict(0.45).code, 'BEARISH');
  });

  it('handles null/NaN gracefully', () => {
    assert.equal(getSentimentVerdict(null).code, 'UNAVAILABLE');
    assert.equal(getSentimentVerdict(Number.NaN).code, 'UNAVAILABLE');
  });
});

describe('PCR Calculator - computeMaxPain', () => {
  it('finds the strike that minimizes total option buyer intrinsic payout', () => {
    const strikes = [
      { strikePrice: 24000, callOI: 1000, putOI: 200 },
      { strikePrice: 24100, callOI: 500, putOI: 500 },
      { strikePrice: 24200, callOI: 200, putOI: 1200 },
    ];
    // At 24000: put payout = (24100-24000)*500 + (24200-24000)*1200 = 50000 + 240000 = 290000
    // At 24100: call payout = (24100-24000)*1000 = 100000; put payout = (24200-24100)*1200 = 120000 -> 220000
    // At 24200: call payout = 200*1000 + 100*500 = 250000
    const result = computeMaxPain(strikes, 24120);
    assert.equal(result.strike, 24100);
    assert.equal(result.totalPayout, 220000);
  });

  it('returns null for empty strikes', () => {
    assert.equal(computeMaxPain([]).strike, null);
  });
});

describe('PCR Calculator - computeOptionChainMetrics', () => {
  it('computes OI PCR, Volume PCR, Support, Resistance, ATM, and Max Pain from NSE-shaped rows', () => {
    const rows = [
      {
        strikePrice: 24000,
        expiryDate: '27-Mar-2026',
        CE: { openInterest: 100000, changeinOpenInterest: 5000, totalTradedVolume: 40000, lastPrice: 250 },
        PE: { openInterest: 300000, changeinOpenInterest: 45000, totalTradedVolume: 120000, lastPrice: 40 },
      },
      {
        strikePrice: 24100,
        expiryDate: '27-Mar-2026',
        CE: { openInterest: 150000, changeinOpenInterest: 10000, totalTradedVolume: 60000, lastPrice: 170 },
        PE: { openInterest: 200000, changeinOpenInterest: 25000, totalTradedVolume: 90000, lastPrice: 75 },
      },
      {
        strikePrice: 24200,
        expiryDate: '27-Mar-2026',
        CE: { openInterest: 250000, changeinOpenInterest: 30000, totalTradedVolume: 100000, lastPrice: 110 },
        PE: { openInterest: 100000, changeinOpenInterest: -5000, totalTradedVolume: 40000, lastPrice: 130 },
      },
      // Different expiry should be ignored
      {
        strikePrice: 24500,
        expiryDate: '03-Apr-2026',
        CE: { openInterest: 999999, totalTradedVolume: 999999 },
        PE: { openInterest: 1, totalTradedVolume: 1 },
      },
    ];

    const metrics = computeOptionChainMetrics({
      symbol: 'NIFTY',
      spotPrice: 24115,
      expiry: '27-Mar-2026',
      expiryDates: ['27-Mar-2026', '03-Apr-2026'],
      rows,
    });

    assert.equal(metrics.totalCallOI, 500000);
    assert.equal(metrics.totalPutOI, 600000);
    assert.equal(metrics.oiPcr, 1.2);
    assert.equal(metrics.volumePcr, 1.25); // 250k / 200k
    assert.equal(metrics.sentiment.code, 'MILDLY_BULLISH');
    assert.equal(metrics.support.strikePrice, 24000);
    assert.equal(metrics.resistance.strikePrice, 24200);
    assert.equal(metrics.atmStrike, 24100);
    assert.equal(metrics.strikes.length, 3);
    assert.equal(metrics.strikes[0].strikePcr, 3);
  });

  it('safely handles zero Call OI without returning Infinity or NaN', () => {
    const metrics = computeOptionChainMetrics({
      symbol: 'FINNIFTY',
      spotPrice: 23000,
      expiry: '27-Mar-2026',
      rows: [{ strikePrice: 23000, expiryDate: '27-Mar-2026', callOI: 0, putOI: 5000 }],
    });
    assert.equal(metrics.oiPcr, null);
    assert.equal(metrics.sentiment.code, 'UNAVAILABLE');
  });
});

describe('PCR Calculator - computeCombinedSignal', () => {
  it('produces Strongly Bullish when PCR, OI change, VIX, and price trend align bullishly', () => {
    const signal = computeCombinedSignal({
      oiPcr: 1.42,
      volumePcr: 1.35,
      totalCallChangeInOI: 100000,
      totalPutChangeInOI: 600000,
      indiaVix: 12.4,
      priceChangePct: 0.9,
    });
    assert.equal(signal.verdict, 'Strongly Bullish');
    assert.ok(signal.score >= 45);
    assert.equal(signal.factors.length, 4);
  });

  it('produces Bearish verdict when PCR is low, calls dominate OI change, VIX spikes, and price drops', () => {
    const signal = computeCombinedSignal({
      oiPcr: 0.58,
      volumePcr: 0.62,
      totalCallChangeInOI: 750000,
      totalPutChangeInOI: 50000,
      indiaVix: 25.5,
      priceChangePct: -1.1,
    });
    assert.equal(signal.verdict, 'Strongly Bearish');
    assert.ok(signal.score <= -45);
  });
});
