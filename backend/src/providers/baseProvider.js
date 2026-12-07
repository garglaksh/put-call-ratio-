/**
 * Base contract for Option Chain Data Providers.
 * Implement this interface to swap NSE public scraping for a broker API
 * (Zerodha Kite, Fyers, Upstox, etc.) without touching PCR calculation or UI.
 */
export class OptionChainProvider {
  constructor(name) {
    this.name = name;
  }

  /**
   * Fetch raw or normalized option chain for a symbol ('NIFTY' | 'BANKNIFTY' | 'FINNIFTY').
   * @param {string} _symbol
   * @returns {Promise<{
   *   symbol: string,
   *   spotPrice: number,
   *   previousClose: number | null,
   *   priceChangePct: number | null,
   *   expiryDates: string[],
   *   rows: Array<object>,
   *   sourceTimestamp: string | null
   * }>}
   */
  async fetchOptionChain(_symbol) {
    throw new Error(`${this.name}: fetchOptionChain() not implemented`);
  }

  /**
   * Fetch India VIX and optional index spot metadata.
   * @returns {Promise<{ indiaVix: number | null, indices: Record<string, { last: number, percentChange: number, previousClose: number }> }>}
   */
  async fetchMarketIndices() {
    return { indiaVix: null, indices: {} };
  }
}
