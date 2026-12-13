import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  mapKiteQuotesToRows,
  parseKiteNfoInstrumentsCsv,
  ZerodhaKiteProvider,
} from './brokerAdapters.js';

describe('ZerodhaKiteProvider helpers', () => {
  const sampleCsv = [
    'instrument_token,exchange_token,tradingsymbol,name,last_price,expiry,strike,tick_size,lot_size,instrument_type,segment,exchange',
    '1001,10,NIFTY26DEC25700CE,NIFTY,0,2026-12-08,25700,0.05,75,CE,NFO-OPT,NFO',
    '1002,11,NIFTY26DEC25700PE,NIFTY,0,2026-12-08,25700,0.05,75,PE,NFO-OPT,NFO',
    '1003,12,NIFTY26DECFUT,NIFTY,0,2026-12-29,0,0.05,75,FUT,NFO-FUT,NFO',
    '1004,13,BANKNIFTY26DEC64000CE,BANKNIFTY,0,2026-12-29,64000,0.05,30,CE,NFO-OPT,NFO',
  ].join('\n');

  it('parses NFO-OPT contracts for the requested symbol only', () => {
    const nifty = parseKiteNfoInstrumentsCsv(sampleCsv, 'NIFTY');
    assert.equal(nifty.length, 2);
    assert.equal(nifty[0].tradingsymbol, 'NIFTY26DEC25700CE');
    assert.equal(nifty[1].instrumentType, 'PE');
  });

  it('maps Kite /quote payloads to normalized CE/PE strike rows', () => {
    const contracts = parseKiteNfoInstrumentsCsv(sampleCsv, 'NIFTY');
    const quotes = {
      'NFO:NIFTY26DEC25700CE': { oi: 120000, volume: 45000, last_price: 155.5 },
      'NFO:NIFTY26DEC25700PE': { oi: 180000, volume: 60000, last_price: 142.0 },
    };

    const rows = mapKiteQuotesToRows(contracts, quotes, '2026-12-08');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].strikePrice, 25700);
    assert.equal(rows[0].CE.openInterest, 120000);
    assert.equal(rows[0].PE.openInterest, 180000);
    assert.equal(rows[0].PE.lastPrice, 142.0);
  });

  it('throws clear configuration error when KITE credentials are absent', async () => {
    const kite = new ZerodhaKiteProvider();
    await assert.rejects(() => kite.fetchOptionChain('NIFTY'), /KITE_API_KEY/);
  });
});
