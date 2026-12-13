import { OptionChainProvider } from './baseProvider.js';
import { config } from '../config.js';

const KITE_SPOT_SYMBOL = {
  NIFTY: 'NSE:NIFTY 50',
  BANKNIFTY: 'NSE:NIFTY BANK',
  FINNIFTY: 'NSE:NIFTY FIN SERVICE',
};

/**
 * Parse Zerodha Kite NFO instruments CSV into option contract descriptors for a given symbol.
 * Expected CSV header includes: instrument_token,exchange_token,tradingsymbol,name,last_price,expiry,strike,tick_size,lot_size,instrument_type,segment,exchange
 */
export function parseKiteNfoInstrumentsCsv(csvText, targetSymbol) {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const header = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const idx = {
    tradingsymbol: header.indexOf('tradingsymbol'),
    name: header.indexOf('name'),
    expiry: header.indexOf('expiry'),
    strike: header.indexOf('strike'),
    instrumentType: header.indexOf('instrument_type'),
    segment: header.indexOf('segment'),
  };

  const upper = targetSymbol.toUpperCase();
  const contracts = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const segment = cols[idx.segment];
    const name = cols[idx.name];
    const optType = cols[idx.instrumentType];
    if (segment !== 'NFO-OPT' || name !== upper || (optType !== 'CE' && optType !== 'PE')) {
      continue;
    }

    const expiry = cols[idx.expiry];
    const strike = Number(cols[idx.strike]);
    const tradingsymbol = cols[idx.tradingsymbol];
    if (!expiry || !Number.isFinite(strike) || !tradingsymbol) continue;

    contracts.push({ tradingsymbol, expiry, strike, instrumentType: optType });
  }

  return contracts;
}

/**
 * Map Kite /quote response dictionary + option contracts into normalized OptionChainProvider rows.
 */
export function mapKiteQuotesToRows(contracts, quotesMap, targetExpiry) {
  const byStrike = new Map();

  for (const c of contracts) {
    if (targetExpiry && c.expiry !== targetExpiry) continue;
    const quoteKey = `NFO:${c.tradingsymbol}`;
    const q = quotesMap?.[quoteKey];
    if (!q) continue;

    const entry = byStrike.get(c.strike) || {
      strikePrice: c.strike,
      expiryDate: c.expiry,
      CE: {},
      PE: {},
    };

    const leg = {
      openInterest: Number(q.oi) || 0,
      changeinOpenInterest: 0, // Kite /quote exposes oi, oi_day_high, oi_day_low
      totalTradedVolume: Number(q.volume) || 0,
      lastPrice: Number(q.last_price) || 0,
    };

    if (c.instrumentType === 'CE') entry.CE = leg;
    else if (c.instrumentType === 'PE') entry.PE = leg;

    byStrike.set(c.strike, entry);
  }

  return Array.from(byStrike.values()).sort((a, b) => a.strikePrice - b.strikePrice);
}

/**
 * Swappable broker adapter for Zerodha Kite Connect.
 * Uses /instruments/NFO CSV (cached 6h) + batched /quote calls (500 instruments per request).
 */
export class ZerodhaKiteProvider extends OptionChainProvider {
  constructor() {
    super('kite');
    this.instrumentsCache = null; // { csvText, fetchedAtMs }
  }

  _authHeaders() {
    if (!config.brokers.kiteApiKey || !config.brokers.kiteAccessToken) {
      throw new Error(
        'Zerodha Kite selected (DATA_SOURCE=kite), but KITE_API_KEY / KITE_ACCESS_TOKEN are missing in .env.'
      );
    }
    return {
      'X-Kite-Version': '3',
      Authorization: `token ${config.brokers.kiteApiKey}:${config.brokers.kiteAccessToken}`,
    };
  }

  async _getNfoInstrumentsCsv() {
    const now = Date.now();
    if (this.instrumentsCache && now - this.instrumentsCache.fetchedAtMs < 6 * 60 * 60 * 1000) {
      return this.instrumentsCache.csvText;
    }

    const res = await fetch('https://api.kite.trade/instruments/NFO', {
      headers: this._authHeaders(),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`Kite instruments API returned HTTP ${res.status}`);
    }
    const csvText = await res.text();
    this.instrumentsCache = { csvText, fetchedAtMs: now };
    return csvText;
  }

  async _fetchQuoteBatch(instrumentKeys) {
    const allQuotes = {};
    const headers = this._authHeaders();

    for (let i = 0; i < instrumentKeys.length; i += 450) {
      const chunk = instrumentKeys.slice(i, i + 450);
      const params = new URLSearchParams();
      for (const k of chunk) params.append('i', k);

      const res = await fetch(`https://api.kite.trade/quote?${params.toString()}`, {
        headers,
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        throw new Error(`Kite quote API returned HTTP ${res.status}`);
      }
      const json = await res.json();
      if (json.status !== 'success' || !json.data) {
        throw new Error(`Kite quote error: ${json.message || 'Unknown error'}`);
      }
      Object.assign(allQuotes, json.data);
    }

    return allQuotes;
  }

  async fetchOptionChain(symbol, requestedExpiry = null) {
    const upper = symbol.toUpperCase();
    const spotInstrument = KITE_SPOT_SYMBOL[upper];
    if (!spotInstrument) {
      throw new Error(`Unsupported symbol for Kite: ${symbol}`);
    }

    const csvText = await this._getNfoInstrumentsCsv();
    const contracts = parseKiteNfoInstrumentsCsv(csvText, upper);
    if (contracts.length === 0) {
      throw new Error(`No NFO-OPT contracts found in Kite instruments for ${upper}`);
    }

    const expiryDates = Array.from(new Set(contracts.map((c) => c.expiry))).sort();
    const targetExpiry =
      requestedExpiry && expiryDates.includes(requestedExpiry) ? requestedExpiry : expiryDates[0];

    // Fetch spot price first to focus strikes near spot if contract count is very large
    const spotQuotes = await this._fetchQuoteBatch([spotInstrument]);
    const spotQuote = spotQuotes[spotInstrument] || {};
    const spotPrice = Number(spotQuote.last_price) || 0;
    const prevClose = Number(spotQuote.ohlc?.close) || null;
    const priceChangePct =
      prevClose && spotPrice ? ((spotPrice - prevClose) / prevClose) * 100 : null;

    const expiryContracts = contracts.filter((c) => c.expiry === targetExpiry);
    const optionKeys = expiryContracts.map((c) => `NFO:${c.tradingsymbol}`);
    const optionQuotes = await this._fetchQuoteBatch(optionKeys);
    const rows = mapKiteQuotesToRows(expiryContracts, optionQuotes, targetExpiry);

    return {
      symbol: upper,
      spotPrice,
      previousClose: prevClose,
      priceChangePct,
      expiryDates,
      rows,
      sourceTimestamp: new Date().toISOString(),
    };
  }

  async fetchMarketIndices() {
    const keys = [
      'NSE:NIFTY 50',
      'NSE:NIFTY BANK',
      'NSE:NIFTY FIN SERVICE',
      'NSE:INDIA VIX',
    ];
    const quotes = await this._fetchQuoteBatch(keys);
    const vix = Number(quotes['NSE:INDIA VIX']?.last_price) || null;
    const indices = {};

    for (const [k, q] of Object.entries(quotes)) {
      const name = k.replace(/^NSE:/, '');
      const last = Number(q.last_price) || 0;
      const previousClose = Number(q.ohlc?.close) || 0;
      const percentChange = previousClose ? ((last - previousClose) / previousClose) * 100 : 0;
      indices[name] = { last, percentChange, previousClose };
    }

    return { indiaVix: vix, indices };
  }
}

/**
 * Swappable broker adapter for Fyers API v3 (/data/options-chain-v3).
 */
export class FyersProvider extends OptionChainProvider {
  constructor() {
    super('fyers');
  }

  async fetchOptionChain(symbol) {
    if (!config.brokers.fyersAppId || !config.brokers.fyersAccessToken) {
      throw new Error(
        'Fyers selected (DATA_SOURCE=fyers), but FYERS_APP_ID / FYERS_ACCESS_TOKEN are missing in .env.'
      );
    }

    const symbolMap = {
      NIFTY: 'NSE:NIFTY50-INDEX',
      BANKNIFTY: 'NSE:NIFTYBANK-INDEX',
      FINNIFTY: 'NSE:FINNIFTY-INDEX',
    };
    const fyersSymbol = symbolMap[symbol.toUpperCase()];
    if (!fyersSymbol) throw new Error(`Unsupported symbol for Fyers: ${symbol}`);

    const url = `https://api-t1.fyers.in/data/options-chain-v3?symbol=${encodeURIComponent(fyersSymbol)}&strikecount=25`;
    const res = await fetch(url, {
      headers: {
        Authorization: `${config.brokers.fyersAppId}:${config.brokers.fyersAccessToken}`,
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      throw new Error(`Fyers API returned HTTP ${res.status}`);
    }

    const json = await res.json();
    if (json.s !== 'ok' || !json.data) {
      throw new Error(`Fyers API error: ${json.message || 'Unknown error'}`);
    }

    const expiryDates = (json.data.expiryData || []).map((e) => e.date);
    const activeExpiry = expiryDates[0] || null;
    const spotPrice = Number(json.data.indiavixData?.ltp ? json.data.optionsChain?.[0]?.ltp : 0);

    // Map Fyers flat CE/PE rows into normalized { strikePrice, expiryDate, CE, PE }
    const byStrike = new Map();
    let underlyingSpot = 0;

    for (const item of json.data.optionsChain || []) {
      if (item.option_type === '' || item.strike_price === -1) {
        underlyingSpot = Number(item.ltp) || underlyingSpot;
        continue;
      }
      const strike = Number(item.strike_price);
      const entry = byStrike.get(strike) || { strikePrice: strike, expiryDate: activeExpiry, CE: {}, PE: {} };
      const leg = {
        openInterest: Number(item.oi) || 0,
        changeinOpenInterest: Number(item.oich) || 0,
        totalTradedVolume: Number(item.volume) || 0,
        lastPrice: Number(item.ltp) || 0,
      };
      if (item.option_type === 'CE') entry.CE = leg;
      if (item.option_type === 'PE') entry.PE = leg;
      byStrike.set(strike, entry);
    }

    return {
      symbol: symbol.toUpperCase(),
      spotPrice: underlyingSpot || spotPrice,
      previousClose: null,
      priceChangePct: null,
      expiryDates,
      rows: Array.from(byStrike.values()),
      sourceTimestamp: new Date().toISOString(),
    };
  }
}

/**
 * Swappable broker adapter for Upstox API v2 (/v2/option/chain).
 */
export class UpstoxProvider extends OptionChainProvider {
  constructor() {
    super('upstox');
  }

  async fetchOptionChain(symbol) {
    if (!config.brokers.upstoxAccessToken) {
      throw new Error(
        'Upstox selected (DATA_SOURCE=upstox), but UPSTOX_ACCESS_TOKEN is missing in .env.'
      );
    }

    const instrumentMap = {
      NIFTY: 'NSE_INDEX|Nifty 50',
      BANKNIFTY: 'NSE_INDEX|Nifty Bank',
      FINNIFTY: 'NSE_INDEX|Nifty Fin Service',
    };
    const instrumentKey = instrumentMap[symbol.toUpperCase()];
    if (!instrumentKey) throw new Error(`Unsupported symbol for Upstox: ${symbol}`);

    const headers = {
      Accept: 'application/json',
      Authorization: `Bearer ${config.brokers.upstoxAccessToken}`,
    };

    const contractRes = await fetch(
      `https://api.upstox.com/v2/option/contract?instrument_key=${encodeURIComponent(instrumentKey)}`,
      { headers, signal: AbortSignal.timeout(10000) }
    );
    if (!contractRes.ok) throw new Error(`Upstox contract API HTTP ${contractRes.status}`);
    const contractJson = await contractRes.json();

    const expiries = Array.from(
      new Set((contractJson.data || []).map((c) => c.expiry).filter(Boolean))
    ).sort();
    const nearestExpiry = expiries[0];
    if (!nearestExpiry) throw new Error(`Upstox returned no expiry dates for ${symbol}`);

    const chainRes = await fetch(
      `https://api.upstox.com/v2/option/chain?instrument_key=${encodeURIComponent(instrumentKey)}&expiry_date=${nearestExpiry}`,
      { headers, signal: AbortSignal.timeout(10000) }
    );
    if (!chainRes.ok) throw new Error(`Upstox option chain API HTTP ${chainRes.status}`);
    const chainJson = await chainRes.json();

    let spotPrice = 0;
    const rows = (chainJson.data || []).map((item) => {
      if (!spotPrice && item.underlying_spot_price) {
        spotPrice = Number(item.underlying_spot_price) || 0;
      }
      return {
        strikePrice: Number(item.strike_price),
        expiryDate: item.expiry || nearestExpiry,
        CE: {
          openInterest: Number(item.call_options?.market_data?.oi) || 0,
          changeinOpenInterest:
            (Number(item.call_options?.market_data?.oi) || 0) -
            (Number(item.call_options?.market_data?.prev_oi) || 0),
          totalTradedVolume: Number(item.call_options?.market_data?.volume) || 0,
          lastPrice: Number(item.call_options?.market_data?.ltp) || 0,
          impliedVolatility: Number(item.call_options?.option_greeks?.iv) || 0,
        },
        PE: {
          openInterest: Number(item.put_options?.market_data?.oi) || 0,
          changeinOpenInterest:
            (Number(item.put_options?.market_data?.oi) || 0) -
            (Number(item.put_options?.market_data?.prev_oi) || 0),
          totalTradedVolume: Number(item.put_options?.market_data?.volume) || 0,
          lastPrice: Number(item.put_options?.market_data?.ltp) || 0,
          impliedVolatility: Number(item.put_options?.option_greeks?.iv) || 0,
        },
      };
    });

    return {
      symbol: symbol.toUpperCase(),
      spotPrice,
      previousClose: null,
      priceChangePct: null,
      expiryDates: expiries,
      rows,
      sourceTimestamp: new Date().toISOString(),
    };
  }
}
