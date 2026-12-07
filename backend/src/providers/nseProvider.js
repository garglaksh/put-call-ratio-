import http2 from 'node:http2';
import zlib from 'node:zlib';
import { OptionChainProvider } from './baseProvider.js';

const NSE_ORIGIN = 'https://www.nseindia.in';

const BASE_HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'accept-language': 'en-US,en;q=0.9',
  'accept-encoding': 'gzip, deflate, br',
};

/**
 * NSE India option chain & market indices scraper using HTTP/2 against www.nseindia.in
 * with session cookie management, contract-info expiry discovery, and v3 option-chain fetching.
 */
export class NseOptionChainProvider extends OptionChainProvider {
  constructor() {
    super('nse');
    this.cookies = new Map();
    this.cookieFetchedAt = 0;
    this.cookieMaxAgeMs = 4 * 60 * 1000;
    this.cookieRefreshPromise = null;
  }

  _extractCookies(headers) {
    const rawCookies = headers['set-cookie'];
    const list = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];

    for (const raw of list) {
      const firstPart = raw.split(';')[0];
      const eqIdx = firstPart.indexOf('=');
      if (eqIdx > 0) {
        const name = firstPart.slice(0, eqIdx).trim();
        const value = firstPart.slice(eqIdx + 1).trim();
        if (name && value) {
          this.cookies.set(name, value);
        }
      }
    }
  }

  _cookieHeader() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  _h2Get(reqPath, extraHeaders = {}, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const client = http2.connect(NSE_ORIGIN);
      let settled = false;

      const finish = (err, val) => {
        if (settled) return;
        settled = true;
        try {
          client.close();
        } catch {
          // ignore
        }
        if (err) reject(err);
        else resolve(val);
      };

      client.on('error', (err) => finish(err));

      const cookieStr = this._cookieHeader();
      const headers = {
        ':path': reqPath,
        ...BASE_HEADERS,
        ...(cookieStr ? { cookie: cookieStr } : {}),
        ...extraHeaders,
      };

      const req = client.request(headers);
      req.setTimeout(timeoutMs, () => {
        req.destroy(new Error(`NSE HTTP/2 request timed out (${reqPath})`));
      });

      let status = 0;
      let resHeaders = {};
      const chunks = [];

      req.on('response', (h) => {
        status = Number(h[':status']) || 0;
        resHeaders = h;
        this._extractCookies(h);
      });

      req.on('data', (chunk) => chunks.push(chunk));

      req.on('end', () => {
        try {
          let buf = Buffer.concat(chunks);
          const enc = resHeaders['content-encoding'];
          if (enc === 'gzip') buf = zlib.gunzipSync(buf);
          else if (enc === 'br') buf = zlib.brotliDecompressSync(buf);
          else if (enc === 'deflate') buf = zlib.inflateSync(buf);

          finish(null, { status, headers: resHeaders, body: buf.toString('utf8') });
        } catch (decodeErr) {
          finish(decodeErr);
        }
      });

      req.on('error', (err) => finish(err));
      req.end();
    });
  }

  async _ensureCookies(forceRefresh = false) {
    const now = Date.now();
    if (
      !forceRefresh &&
      this.cookies.size > 0 &&
      now - this.cookieFetchedAt < this.cookieMaxAgeMs
    ) {
      return;
    }

    if (this.cookieRefreshPromise) {
      return this.cookieRefreshPromise;
    }

    this.cookieRefreshPromise = (async () => {
      try {
        if (forceRefresh) this.cookies.clear();

        // Warm session cookies via homepage and option-chain page
        await this._h2Get('/', {
          accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        }).catch(() => {});

        await this._h2Get('/option-chain', {
          accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          referer: `${NSE_ORIGIN}/`,
        }).catch(() => {});

        this.cookieFetchedAt = Date.now();
      } finally {
        this.cookieRefreshPromise = null;
      }
    })();

    return this.cookieRefreshPromise;
  }

  async _fetchJsonWithRetry(reqPath, maxAttempts = 3) {
    let lastError = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await this._ensureCookies(attempt > 1);

        const res = await this._h2Get(reqPath, {
          accept: 'application/json, text/plain, */*',
          referer: `${NSE_ORIGIN}/option-chain`,
        });

        if (res.status === 401 || res.status === 403) {
          throw new Error(`NSE returned HTTP ${res.status} (session cookie rejected or rate-limited)`);
        }

        if (res.status < 200 || res.status >= 300) {
          throw new Error(`NSE returned HTTP ${res.status} for ${reqPath}`);
        }

        const text = res.body?.trim();
        if (!text || text.startsWith('<')) {
          throw new Error('NSE returned HTML challenge instead of JSON');
        }

        return JSON.parse(text);
      } catch (err) {
        lastError = err;
        if (attempt < maxAttempts) {
          const delayMs = 400 * 2 ** (attempt - 1);
          await new Promise((r) => setTimeout(r, delayMs));
        }
      }
    }

    throw new Error(
      `NSE fetch failed after ${maxAttempts} attempts: ${lastError?.message || 'Unknown error'}`
    );
  }

  async fetchOptionChain(symbol, requestedExpiry = null) {
    const upperSymbol = symbol.toUpperCase();
    const cleanSymbol = encodeURIComponent(upperSymbol);

    // 1. Discover valid expiry dates from NSE contract-info
    const contractInfo = await this._fetchJsonWithRetry(
      `/api/option-chain-contract-info?symbol=${cleanSymbol}`
    );

    const expiryDates = Array.isArray(contractInfo?.expiryDates)
      ? contractInfo.expiryDates
      : [];

    const targetExpiry =
      requestedExpiry && expiryDates.includes(requestedExpiry)
        ? requestedExpiry
        : expiryDates[0] || requestedExpiry || null;

    if (!targetExpiry) {
      throw new Error(`NSE returned no expiry dates for ${upperSymbol}`);
    }

    // 2. Fetch option-chain-v3 for the target expiry
    const payload = await this._fetchJsonWithRetry(
      `/api/option-chain-v3?type=Indices&symbol=${cleanSymbol}&expiry=${encodeURIComponent(targetExpiry)}`
    );

    const records = payload?.records;
    if (!records || !Array.isArray(records.data) || records.data.length === 0) {
      throw new Error(`NSE returned empty option chain records for ${upperSymbol} (${targetExpiry})`);
    }

    // Normalize v3's `expiryDates` field on rows to `expiryDate`
    const rows = records.data.map((row) => ({
      ...row,
      expiryDate: row.expiryDate || row.expiryDates || targetExpiry,
    }));

    return {
      symbol: upperSymbol,
      spotPrice:
        Number(records.underlyingValue) ||
        Number(rows[0]?.CE?.underlyingValue) ||
        Number(rows[0]?.PE?.underlyingValue) ||
        0,
      previousClose: null,
      priceChangePct: null,
      expiryDates: expiryDates.length > 0 ? expiryDates : [targetExpiry],
      rows,
      sourceTimestamp: records.timestamp || null,
    };
  }

  async fetchMarketIndices() {
    const payload = await this._fetchJsonWithRetry('/api/allIndices', 2);
    const list = Array.isArray(payload?.data) ? payload.data : [];

    let indiaVix = null;
    const indices = {};

    for (const item of list) {
      const name = item.index || item.indexSymbol;
      if (!name) continue;
      if (name.toUpperCase() === 'INDIA VIX') {
        indiaVix = Number(item.last) || null;
      }
      if (
        ['NIFTY 50', 'NIFTY BANK', 'NIFTY FIN SERVICE', 'INDIA VIX'].includes(name.toUpperCase())
      ) {
        indices[name.toUpperCase()] = {
          last: Number(item.last) || 0,
          percentChange: Number(item.percentChange) || 0,
          previousClose: Number(item.previousClose) || 0,
        };
      }
    }

    return { indiaVix, indices };
  }
}
