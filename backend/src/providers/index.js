import { config, SUPPORTED_SYMBOLS } from '../config.js';
import { db } from '../db/database.js';
import { NseOptionChainProvider } from './nseProvider.js';
import { FyersProvider, UpstoxProvider, ZerodhaKiteProvider } from './brokerAdapters.js';

const PROVIDERS = {
  nse: () => new NseOptionChainProvider(),
  kite: () => new ZerodhaKiteProvider(),
  fyers: () => new FyersProvider(),
  upstox: () => new UpstoxProvider(),
};

export function createProvider(sourceName = config.dataSource) {
  const factory = PROVIDERS[sourceName] || PROVIDERS.nse;
  return factory();
}

const INDEX_NAME_BY_SYMBOL = {
  NIFTY: 'NIFTY 50',
  BANKNIFTY: 'NIFTY BANK',
  FINNIFTY: 'NIFTY FIN SERVICE',
};

/**
 * Check whether NSE regular equity derivatives session is currently open
 * (Monday-Friday, 09:15 to 15:30 IST).
 * @param {Date} [date]
 */
export function isNseMarketOpen(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  if (map.weekday === 'Sat' || map.weekday === 'Sun') return false;

  const hour = Number(map.hour);
  const minute = Number(map.minute);
  const minsSinceMidnight = hour * 60 + minute;
  return minsSinceMidnight >= 9 * 60 + 15 && minsSinceMidnight <= 15 * 60 + 30;
}

/**
 * Caching & stale-fallback service wrapping any OptionChainProvider.
 * Persists the last successful option chain in SQLite so when the market
 * is closed or upstream is unreachable, the last closing/saved data is returned.
 * Never returns fabricated/fake data as live.
 */
export class MarketDataService {
  constructor(provider = createProvider(), store = db) {
    this.provider = provider;
    this.store = store;
    this.chainCache = new Map(); // symbol -> { data, fetchedAtMs, fetchedAtIso }
    this.inFlightChains = new Map(); // symbol -> Promise
    this.indicesCache = null; // { data, fetchedAtMs, fetchedAtIso }
    this.inFlightIndices = null;
  }

  getSourceName() {
    return this.provider.name;
  }

  setProvider(sourceName) {
    if (!PROVIDERS[sourceName]) {
      throw new Error(`Unknown data source "${sourceName}". Valid: ${Object.keys(PROVIDERS).join(', ')}`);
    }
    this.provider = createProvider(sourceName);
    this.chainCache.clear();
    this.indicesCache = null;
  }

  async getMarketIndices(forceRefresh = false) {
    const now = Date.now();
    if (
      !forceRefresh &&
      this.indicesCache &&
      now - this.indicesCache.fetchedAtMs < config.cacheTtlMs
    ) {
      return { ...this.indicesCache.data, stale: false, error: null };
    }

    if (this.inFlightIndices) {
      return this.inFlightIndices;
    }

    this.inFlightIndices = (async () => {
      try {
        const data = await this.provider.fetchMarketIndices();
        this.indicesCache = {
          data,
          fetchedAtMs: Date.now(),
          fetchedAtIso: new Date().toISOString(),
        };
        return { ...data, stale: false, error: null };
      } catch (err) {
        if (this.indicesCache) {
          return {
            ...this.indicesCache.data,
            stale: true,
            error: err.message,
          };
        }
        return { indiaVix: null, indices: {}, stale: true, error: err.message };
      } finally {
        this.inFlightIndices = null;
      }
    })();

    return this.inFlightIndices;
  }

  /**
   * Fetch raw option chain with 30-60s TTL cache and stale/SQLite fallback on failure.
   * @param {string} symbol
   * @param {boolean} forceRefresh
   * @param {string | null} [expiry]
   */
  async getOptionChain(symbol, forceRefresh = false, expiry = null) {
    const cleanSymbol = symbol.toUpperCase();
    if (!SUPPORTED_SYMBOLS.includes(cleanSymbol)) {
      throw new Error(`Unsupported symbol "${symbol}". Supported: ${SUPPORTED_SYMBOLS.join(', ')}`);
    }

    const cacheKey = `${cleanSymbol}:${expiry || 'nearest'}`;
    const marketOpen = isNseMarketOpen();
    const now = Date.now();
    const cached = this.chainCache.get(cacheKey);

    if (!forceRefresh && cached && now - cached.fetchedAtMs < config.cacheTtlMs) {
      const indices = await this.getMarketIndices(false);
      const indexMeta = indices.indices?.[INDEX_NAME_BY_SYMBOL[cleanSymbol]] || null;

      return {
        live: true,
        stale: false,
        cached: true,
        fromDbCache: false,
        marketOpen,
        source: this.provider.name,
        fetchedAt: cached.fetchedAtIso,
        cacheAgeMs: now - cached.fetchedAtMs,
        cacheTtlMs: config.cacheTtlMs,
        indiaVix: indices.indiaVix,
        indexMeta,
        error: null,
        raw: cached.data,
      };
    }

    if (this.inFlightChains.has(cacheKey)) {
      return this.inFlightChains.get(cacheKey);
    }

    const promise = (async () => {
      try {
        const [raw, indices] = await Promise.all([
          this.provider.fetchOptionChain(cleanSymbol, expiry),
          this.getMarketIndices(forceRefresh),
        ]);

        const fetchedAtIso = new Date().toISOString();
        this.chainCache.set(cacheKey, {
          data: raw,
          fetchedAtMs: Date.now(),
          fetchedAtIso,
        });

        const indexMeta = indices.indices?.[INDEX_NAME_BY_SYMBOL[cleanSymbol]] || null;

        // Persist last successful payload to SQLite so it survives market close & restarts
        if (this.store?.saveLastOptionChain && (!expiry || expiry === raw.expiryDates?.[0])) {
          this.store.saveLastOptionChain({
            symbol: cleanSymbol,
            source: this.provider.name,
            raw,
            indiaVix: indices.indiaVix,
            indexMeta,
            fetchedAt: fetchedAtIso,
          });
        }

        return {
          live: true,
          stale: false,
          cached: false,
          fromDbCache: false,
          marketOpen,
          source: this.provider.name,
          fetchedAt: fetchedAtIso,
          cacheAgeMs: 0,
          cacheTtlMs: config.cacheTtlMs,
          indiaVix: indices.indiaVix,
          indexMeta,
          error: null,
          raw,
        };
      } catch (err) {
        const staleEntry = this.chainCache.get(cacheKey);
        if (staleEntry) {
          return {
            live: false,
            stale: true,
            cached: true,
            fromDbCache: false,
            marketOpen,
            source: this.provider.name,
            fetchedAt: staleEntry.fetchedAtIso,
            cacheAgeMs: Date.now() - staleEntry.fetchedAtMs,
            cacheTtlMs: config.cacheTtlMs,
            indiaVix: this.indicesCache?.data?.indiaVix ?? null,
            indexMeta:
              this.indicesCache?.data?.indices?.[INDEX_NAME_BY_SYMBOL[cleanSymbol]] ?? null,
            error: err.message,
            raw: staleEntry.data,
          };
        }

        // Fall back to last persisted snapshot from SQLite (e.g. market closed or after server restart)
        const dbEntry = this.store?.getLastOptionChain
          ? this.store.getLastOptionChain(cleanSymbol)
          : null;
        if (dbEntry && dbEntry.raw) {
          return {
            live: false,
            stale: true,
            cached: true,
            fromDbCache: true,
            marketOpen,
            source: dbEntry.source || this.provider.name,
            fetchedAt: dbEntry.fetchedAt,
            cacheAgeMs: Math.max(0, Date.now() - new Date(dbEntry.fetchedAt).getTime()),
            cacheTtlMs: config.cacheTtlMs,
            indiaVix: dbEntry.indiaVix,
            indexMeta: dbEntry.indexMeta,
            error: err.message,
            raw: dbEntry.raw,
          };
        }

        return {
          live: false,
          stale: false,
          cached: false,
          fromDbCache: false,
          marketOpen,
          source: this.provider.name,
          fetchedAt: null,
          cacheAgeMs: null,
          cacheTtlMs: config.cacheTtlMs,
          indiaVix: null,
          indexMeta: null,
          error: err.message,
          raw: null,
        };
      } finally {
        this.inFlightChains.delete(cacheKey);
      }
    })();

    this.inFlightChains.set(cacheKey, promise);
    return promise;
  }
}

export const marketDataService = new MarketDataService();
