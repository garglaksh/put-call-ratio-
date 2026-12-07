import { OptionChainProvider } from './baseProvider.js';
import { config } from '../config.js';

/**
 * Swappable broker adapter for Zerodha Kite Connect.
 * Plug in instrument token lookup + quote/OI fetching when ready.
 */
export class ZerodhaKiteProvider extends OptionChainProvider {
  constructor() {
    super('kite');
  }

  async fetchOptionChain(_symbol) {
    if (!config.brokers.kiteApiKey || !config.brokers.kiteAccessToken) {
      throw new Error(
        'Zerodha Kite selected (DATA_SOURCE=kite), but KITE_API_KEY / KITE_ACCESS_TOKEN are missing in .env.'
      );
    }
    // Kite Connect does not expose a single /option-chain endpoint natively;
    // it requires fetching NFO instruments CSV + /quote?i=NFO:... batched by 500 instruments.
    throw new Error(
      'Zerodha Kite adapter scaffolded: wire your NFO instrument mapping & /quote batch call in backend/src/providers/brokerAdapters.js.'
    );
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
