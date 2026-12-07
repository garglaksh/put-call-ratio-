import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isNseMarketOpen, MarketDataService } from './index.js';
import { OptionChainProvider } from './baseProvider.js';
import { PcrDatabase } from '../db/database.js';

class MockProvider extends OptionChainProvider {
  constructor() {
    super('mock');
    this.shouldFail = false;
    this.calls = 0;
  }

  async fetchOptionChain(symbol) {
    this.calls += 1;
    if (this.shouldFail) {
      throw new Error('Upstream 403 Forbidden');
    }
    return {
      symbol,
      spotPrice: 24200,
      previousClose: 24100,
      priceChangePct: 0.41,
      expiryDates: ['27-Mar-2026'],
      rows: [{ strikePrice: 24200, expiryDate: '27-Mar-2026', callOI: 1000, putOI: 1350 }],
      sourceTimestamp: '27-Mar-2026 15:30:00',
    };
  }

  async fetchMarketIndices() {
    return { indiaVix: 13.8, indices: {} };
  }
}

describe('isNseMarketOpen', () => {
  it('returns true during NSE weekday trading hours (IST) and false on weekends/after-hours', () => {
    // 2026-12-04 is a Friday. 11:00 IST = 05:30 UTC
    assert.equal(isNseMarketOpen(new Date('2026-12-04T05:30:00Z')), true);
    // 16:00 IST = 10:30 UTC (after close)
    assert.equal(isNseMarketOpen(new Date('2026-12-04T10:30:00Z')), false);
    // 2026-12-05 is Saturday
    assert.equal(isNseMarketOpen(new Date('2026-12-05T06:00:00Z')), false);
  });
});

describe('MarketDataService caching, stale fallback & SQLite market-closed persistence', () => {
  it('caches live responses within TTL and returns stale cache when upstream later fails', async () => {
    const provider = new MockProvider();
    const memDb = new PcrDatabase(':memory:');
    const service = new MarketDataService(provider, memDb);

    const first = await service.getOptionChain('NIFTY', false);
    assert.equal(first.live, true);
    assert.equal(first.stale, false);
    assert.equal(first.cached, false);
    assert.equal(provider.calls, 1);

    // Second call within TTL hits cache
    const second = await service.getOptionChain('NIFTY', false);
    assert.equal(second.live, true);
    assert.equal(second.cached, true);
    assert.equal(provider.calls, 1);

    // Force refresh while upstream fails -> returns stale cached data with error
    provider.shouldFail = true;
    const third = await service.getOptionChain('NIFTY', true);
    assert.equal(third.live, false);
    assert.equal(third.stale, true);
    assert.ok(third.error.includes('Upstream 403'));
    assert.ok(third.raw !== null);

    memDb.close();
  });

  it('restores last persisted option chain from SQLite across restarts when market is closed/unreachable', async () => {
    const memDb = new PcrDatabase(':memory:');
    const provider1 = new MockProvider();
    const service1 = new MarketDataService(provider1, memDb);

    const liveRes = await service1.getOptionChain('NIFTY', false);
    assert.equal(liveRes.live, true);

    // Simulate server restart with empty in-memory cache and failing upstream
    const provider2 = new MockProvider();
    provider2.shouldFail = true;
    const service2 = new MarketDataService(provider2, memDb);

    const fallbackRes = await service2.getOptionChain('NIFTY', false);
    assert.equal(fallbackRes.live, false);
    assert.equal(fallbackRes.stale, true);
    assert.equal(fallbackRes.fromDbCache, true);
    assert.equal(fallbackRes.raw.spotPrice, 24200);
    assert.equal(fallbackRes.indiaVix, 13.8);

    memDb.close();
  });

  it('returns null data and live=false when upstream fails with no prior cache or DB entry', async () => {
    const provider = new MockProvider();
    provider.shouldFail = true;
    const memDb = new PcrDatabase(':memory:');
    const service = new MarketDataService(provider, memDb);

    const res = await service.getOptionChain('BANKNIFTY', false);
    assert.equal(res.live, false);
    assert.equal(res.stale, false);
    assert.equal(res.fromDbCache, false);
    assert.equal(res.raw, null);
    assert.ok(res.error.includes('Upstream 403'));

    memDb.close();
  });
});
