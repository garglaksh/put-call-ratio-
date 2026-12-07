/**
 * Pure, unit-tested Put-Call Ratio (PCR), Max Pain, Support/Resistance,
 * Sentiment Verdict, and Multi-Factor Combined Signal calculator.
 *
 * Educational note: PCR is treated as a contrarian indicator for Indian index options
 * (high put writing / high PCR signals strong put support -> bullish bias;
 * low PCR signals heavy call writing / overbought complacency -> bearish bias).
 */

export const SENTIMENT_THRESHOLDS = {
  STRONGLY_BULLISH_MIN: 1.3, // strictly > 1.3
  MILDLY_BULLISH_MIN: 1.0,   // 1.0 to 1.3 inclusive
  NEUTRAL_MIN: 0.7,          // 0.7 to < 1.0
};

/**
 * Round to a fixed number of decimal places safely.
 * @param {number} value
 * @param {number} decimals
 * @returns {number}
 */
export function roundTo(value, decimals = 2) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Classify OI PCR into an actionable contrarian sentiment verdict.
 * - > 1.3: Strongly Bullish / Oversold
 * - 1.0 - 1.3: Mildly Bullish
 * - 0.7 - 1.0: Neutral
 * - < 0.7: Bearish / Overbought
 *
 * @param {number | null | undefined} oiPcr
 */
export function getSentimentVerdict(oiPcr) {
  if (oiPcr === null || oiPcr === undefined || !Number.isFinite(oiPcr)) {
    return {
      code: 'UNAVAILABLE',
      label: 'Unavailable',
      tone: 'neutral',
      summary: 'Insufficient Open Interest data to compute sentiment.',
    };
  }

  if (oiPcr > SENTIMENT_THRESHOLDS.STRONGLY_BULLISH_MIN) {
    return {
      code: 'STRONGLY_BULLISH',
      label: 'Strongly Bullish / Oversold',
      tone: 'bullish-strong',
      summary:
        'Put OI substantially exceeds Call OI (> 1.30). Heavy put writing / oversold positioning often signals strong downside support (contrarian bullish).',
    };
  }

  if (oiPcr >= SENTIMENT_THRESHOLDS.MILDLY_BULLISH_MIN) {
    return {
      code: 'MILDLY_BULLISH',
      label: 'Mildly Bullish',
      tone: 'bullish',
      summary:
        'Put OI leads Call OI (1.00 – 1.30). Steady put-writer confidence suggests underlying support with a positive bias.',
    };
  }

  if (oiPcr >= SENTIMENT_THRESHOLDS.NEUTRAL_MIN) {
    return {
      code: 'NEUTRAL',
      label: 'Neutral',
      tone: 'neutral',
      summary:
        'Call and Put OI are relatively balanced (0.70 – 0.99). Market looks rangebound without a strong directional skew.',
    };
  }

  return {
    code: 'BEARISH',
    label: 'Bearish / Overbought',
    tone: 'bearish',
    summary:
      'Call OI dominates Put OI (< 0.70). Aggressive call writing or overbought positioning signals overhead resistance (contrarian bearish).',
  };
}

/**
 * Compute Max Pain strike: the strike price where total option buyer payout
 * (intrinsic value at expiry) across all open contracts is minimized.
 *
 * @param {Array<{strikePrice: number, callOI: number, putOI: number}>} strikes
 * @param {number | null} spotPrice Optional tie-breaker near spot
 * @returns {{ strike: number | null, totalPayout: number, curve: Array<{strikePrice: number, totalPayout: number}> }}
 */
export function computeMaxPain(strikes, spotPrice = null) {
  if (!Array.isArray(strikes) || strikes.length === 0) {
    return { strike: null, totalPayout: 0, curve: [] };
  }

  const validStrikes = strikes
    .filter((s) => Number.isFinite(s.strikePrice) && (s.callOI > 0 || s.putOI > 0))
    .sort((a, b) => a.strikePrice - b.strikePrice);

  if (validStrikes.length === 0) {
    return { strike: null, totalPayout: 0, curve: [] };
  }

  let bestStrike = validStrikes[0].strikePrice;
  let minPayout = Infinity;
  const curve = [];

  for (const candidate of validStrikes) {
    const settlement = candidate.strikePrice;
    let totalPayout = 0;

    for (const leg of validStrikes) {
      const callIntrinsic = Math.max(0, settlement - leg.strikePrice);
      const putIntrinsic = Math.max(0, leg.strikePrice - settlement);
      totalPayout += callIntrinsic * (leg.callOI || 0) + putIntrinsic * (leg.putOI || 0);
    }

    curve.push({ strikePrice: settlement, totalPayout });

    const isLower = totalPayout < minPayout;
    const isCloserTie =
      totalPayout === minPayout &&
      spotPrice !== null &&
      Number.isFinite(spotPrice) &&
      Math.abs(settlement - spotPrice) < Math.abs(bestStrike - spotPrice);

    if (isLower || isCloserTie) {
      minPayout = totalPayout;
      bestStrike = settlement;
    }
  }

  return {
    strike: bestStrike,
    totalPayout: minPayout,
    curve,
  };
}

/**
 * Normalize raw NSE option-chain rows (or pre-normalized rows) for a target expiry
 * and compute all strike-level and aggregate PCR metrics.
 *
 * @param {object} input
 * @param {string} input.symbol
 * @param {number} input.spotPrice
 * @param {string} [input.expiry]
 * @param {string[]} [input.expiryDates]
 * @param {Array<object>} input.rows Normalized strike rows or NSE `records.data` rows
 */
export function computeOptionChainMetrics(input) {
  const {
    symbol = 'NIFTY',
    spotPrice = 0,
    expiry = null,
    expiryDates = [],
    rows = [],
  } = input || {};

  const targetExpiry = expiry || expiryDates[0] || null;

  // Group/normalize rows by strikePrice for the chosen expiry
  const strikeMap = new Map();

  for (const row of rows) {
    const rowExpiry = row.expiryDate || row.expiryDates;
    if (targetExpiry && rowExpiry && rowExpiry !== targetExpiry) {
      continue;
    }

    const strikePrice = Number(row.strikePrice);
    if (!Number.isFinite(strikePrice)) continue;

    // Support both normalized format and raw NSE { CE, PE } format
    const ce = row.CE || row.ce || {};
    const pe = row.PE || row.pe || {};

    const callOI = Number(row.callOI ?? ce.openInterest ?? 0) || 0;
    const putOI = Number(row.putOI ?? pe.openInterest ?? 0) || 0;
    const callChangeInOI = Number(row.callChangeInOI ?? ce.changeinOpenInterest ?? 0) || 0;
    const putChangeInOI = Number(row.putChangeInOI ?? pe.changeinOpenInterest ?? 0) || 0;
    const callVolume = Number(row.callVolume ?? ce.totalTradedVolume ?? 0) || 0;
    const putVolume = Number(row.putVolume ?? pe.totalTradedVolume ?? 0) || 0;
    const callLTP = Number(row.callLTP ?? ce.lastPrice ?? 0) || 0;
    const putLTP = Number(row.putLTP ?? pe.lastPrice ?? 0) || 0;
    const callIV = Number(row.callIV ?? ce.impliedVolatility ?? 0) || 0;
    const putIV = Number(row.putIV ?? pe.impliedVolatility ?? 0) || 0;

    const existing = strikeMap.get(strikePrice) || {
      strikePrice,
      callOI: 0,
      putOI: 0,
      callChangeInOI: 0,
      putChangeInOI: 0,
      callVolume: 0,
      putVolume: 0,
      callLTP: 0,
      putLTP: 0,
      callIV: 0,
      putIV: 0,
    };

    existing.callOI += callOI;
    existing.putOI += putOI;
    existing.callChangeInOI += callChangeInOI;
    existing.putChangeInOI += putChangeInOI;
    existing.callVolume += callVolume;
    existing.putVolume += putVolume;
    if (callLTP) existing.callLTP = callLTP;
    if (putLTP) existing.putLTP = putLTP;
    if (callIV) existing.callIV = callIV;
    if (putIV) existing.putIV = putIV;

    strikeMap.set(strikePrice, existing);
  }

  const strikes = Array.from(strikeMap.values())
    .sort((a, b) => a.strikePrice - b.strikePrice)
    .map((s) => ({
      ...s,
      strikePcr: s.callOI > 0 ? roundTo(s.putOI / s.callOI, 2) : null,
      volumePcr: s.callVolume > 0 ? roundTo(s.putVolume / s.callVolume, 2) : null,
    }));

  let totalCallOI = 0;
  let totalPutOI = 0;
  let totalCallVolume = 0;
  let totalPutVolume = 0;
  let totalCallChangeInOI = 0;
  let totalPutChangeInOI = 0;

  let highestPutOIStrike = null;
  let highestCallOIStrike = null;
  let atmStrike = null;
  let minSpotDistance = Infinity;

  for (const s of strikes) {
    totalCallOI += s.callOI;
    totalPutOI += s.putOI;
    totalCallVolume += s.callVolume;
    totalPutVolume += s.putVolume;
    totalCallChangeInOI += s.callChangeInOI;
    totalPutChangeInOI += s.putChangeInOI;

    if (
      s.putOI > 0 &&
      (!highestPutOIStrike || s.putOI > highestPutOIStrike.oi)
    ) {
      highestPutOIStrike = { strikePrice: s.strikePrice, oi: s.putOI };
    }

    if (
      s.callOI > 0 &&
      (!highestCallOIStrike || s.callOI > highestCallOIStrike.oi)
    ) {
      highestCallOIStrike = { strikePrice: s.strikePrice, oi: s.callOI };
    }

    if (Number.isFinite(spotPrice) && spotPrice > 0) {
      const dist = Math.abs(s.strikePrice - spotPrice);
      if (dist < minSpotDistance) {
        minSpotDistance = dist;
        atmStrike = s.strikePrice;
      }
    }
  }

  const oiPcr = totalCallOI > 0 ? roundTo(totalPutOI / totalCallOI, 4) : null;
  const volumePcr = totalCallVolume > 0 ? roundTo(totalPutVolume / totalCallVolume, 4) : null;
  const changeInOiRatio =
    totalCallChangeInOI !== 0
      ? roundTo(totalPutChangeInOI / Math.abs(totalCallChangeInOI), 2)
      : null;

  const maxPain = computeMaxPain(strikes, spotPrice);
  const sentiment = getSentimentVerdict(oiPcr);

  return {
    symbol,
    expiry: targetExpiry,
    expiryDates,
    spotPrice: roundTo(spotPrice, 2),
    atmStrike,
    oiPcr,
    volumePcr,
    changeInOiRatio,
    totalCallOI,
    totalPutOI,
    totalCallVolume,
    totalPutVolume,
    totalCallChangeInOI,
    totalPutChangeInOI,
    support: highestPutOIStrike,
    resistance: highestCallOIStrike,
    maxPain: {
      strike: maxPain.strike,
      totalPayout: maxPain.totalPayout,
    },
    sentiment,
    strikes,
  };
}

/**
 * Combine PCR, OI Change, India VIX, and Price Trend into a single weighted
 * directional verdict with transparent factor breakdown and explanation.
 *
 * @param {object} params
 * @param {number | null} params.oiPcr
 * @param {number | null} [params.volumePcr]
 * @param {number} [params.totalCallChangeInOI]
 * @param {number} [params.totalPutChangeInOI]
 * @param {number | null} [params.indiaVix]
 * @param {number | null} [params.priceChangePct] Intraday or recent trend % change
 */
export function computeCombinedSignal({
  oiPcr,
  volumePcr = null,
  totalCallChangeInOI = 0,
  totalPutChangeInOI = 0,
  indiaVix = null,
  priceChangePct = null,
}) {
  const factors = [];
  let weightedScore = 0;
  let totalWeight = 0;

  // 1. OI & Volume PCR (Weight: 40)
  if (oiPcr !== null && Number.isFinite(oiPcr)) {
    let pcrScore = 0;
    let pcrReading = 'Neutral';
    if (oiPcr > 1.3) {
      pcrScore = 1.0;
      pcrReading = `Strongly Bullish (${roundTo(oiPcr, 2)})`;
    } else if (oiPcr >= 1.0) {
      pcrScore = 0.45;
      pcrReading = `Mildly Bullish (${roundTo(oiPcr, 2)})`;
    } else if (oiPcr >= 0.7) {
      pcrScore = 0;
      pcrReading = `Neutral (${roundTo(oiPcr, 2)})`;
    } else {
      pcrScore = -0.85;
      pcrReading = `Bearish / Overbought (${roundTo(oiPcr, 2)})`;
    }

    // Slight confirmation nudge from Volume PCR if aligned
    if (volumePcr !== null && Number.isFinite(volumePcr)) {
      if (volumePcr > 1.1 && pcrScore > 0) pcrScore = Math.min(1, pcrScore + 0.1);
      if (volumePcr < 0.8 && pcrScore < 0) pcrScore = Math.max(-1, pcrScore - 0.1);
    }

    weightedScore += pcrScore * 40;
    totalWeight += 40;
    factors.push({
      key: 'pcr',
      label: 'OI & Volume PCR',
      score: roundTo(pcrScore, 2),
      weight: 40,
      reading: pcrReading,
      detail:
        volumePcr !== null
          ? `OI PCR ${roundTo(oiPcr, 2)} | Vol PCR ${roundTo(volumePcr, 2)}`
          : `OI PCR ${roundTo(oiPcr, 2)}`,
    });
  }

  // 2. Fresh OI Change (Put ΔOI vs Call ΔOI) (Weight: 25)
  const netPutMinusCallChg = (totalPutChangeInOI || 0) - (totalCallChangeInOI || 0);
  const absChgMagnitude = Math.abs(totalPutChangeInOI || 0) + Math.abs(totalCallChangeInOI || 0);
  if (absChgMagnitude > 0) {
    const ratio = netPutMinusCallChg / absChgMagnitude; // -1 to +1
    const oiChgScore = Math.max(-1, Math.min(1, ratio * 1.4));
    let reading = 'Balanced OI Flow';
    if (oiChgScore > 0.25) reading = 'Put Writing Dominates';
    else if (oiChgScore < -0.25) reading = 'Call Writing Dominates';

    weightedScore += oiChgScore * 25;
    totalWeight += 25;
    factors.push({
      key: 'oiChange',
      label: 'OI Change Flow',
      score: roundTo(oiChgScore, 2),
      weight: 25,
      reading,
      detail: `Put ΔOI: ${formatCompact(totalPutChangeInOI)} vs Call ΔOI: ${formatCompact(totalCallChangeInOI)}`,
    });
  }

  // 3. India VIX Regime (Weight: 15)
  if (indiaVix !== null && Number.isFinite(indiaVix) && indiaVix > 0) {
    let vixScore = 0;
    let reading = `Moderate Volatility (${roundTo(indiaVix, 2)})`;
    if (indiaVix < 13) {
      vixScore = 0.4;
      reading = `Low VIX / Calm (${roundTo(indiaVix, 2)})`;
    } else if (indiaVix <= 18) {
      vixScore = 0.1;
      reading = `Normal VIX (${roundTo(indiaVix, 2)})`;
    } else if (indiaVix <= 24) {
      vixScore = -0.45;
      reading = `Elevated VIX (${roundTo(indiaVix, 2)})`;
    } else {
      vixScore = -0.9;
      reading = `High Fear VIX (${roundTo(indiaVix, 2)})`;
    }

    weightedScore += vixScore * 15;
    totalWeight += 15;
    factors.push({
      key: 'vix',
      label: 'India VIX',
      score: roundTo(vixScore, 2),
      weight: 15,
      reading,
      detail:
        indiaVix > 18
          ? 'Elevated implied volatility warns of sharper swings & wider stops.'
          : 'Contained volatility supports trend/support stability.',
    });
  } else {
    factors.push({
      key: 'vix',
      label: 'India VIX',
      score: 0,
      weight: 0,
      reading: 'Unavailable',
      detail: 'India VIX feed unavailable; excluded from composite score.',
    });
  }

  // 4. Price Trend / Momentum (Weight: 20)
  if (priceChangePct !== null && Number.isFinite(priceChangePct)) {
    let trendScore = 0;
    let reading = `Flat (${priceChangePct >= 0 ? '+' : ''}${roundTo(priceChangePct, 2)}%)`;
    if (priceChangePct >= 0.75) {
      trendScore = 0.9;
      reading = `Strong Uptrend (+${roundTo(priceChangePct, 2)}%)`;
    } else if (priceChangePct >= 0.2) {
      trendScore = 0.45;
      reading = `Mild Uptrend (+${roundTo(priceChangePct, 2)}%)`;
    } else if (priceChangePct <= -0.75) {
      trendScore = -0.9;
      reading = `Strong Downtrend (${roundTo(priceChangePct, 2)}%)`;
    } else if (priceChangePct <= -0.2) {
      trendScore = -0.45;
      reading = `Mild Downtrend (${roundTo(priceChangePct, 2)}%)`;
    }

    weightedScore += trendScore * 20;
    totalWeight += 20;
    factors.push({
      key: 'priceTrend',
      label: 'Spot Price Trend',
      score: roundTo(trendScore, 2),
      weight: 20,
      reading,
      detail: `Spot change ${priceChangePct >= 0 ? '+' : ''}${roundTo(priceChangePct, 2)}% vs reference`,
    });
  }

  const normalizedScore = totalWeight > 0 ? roundTo((weightedScore / totalWeight) * 100, 1) : 0;

  let verdict = 'Neutral / Rangebound';
  let tone = 'neutral';
  if (normalizedScore >= 45) {
    verdict = 'Strongly Bullish';
    tone = 'bullish-strong';
  } else if (normalizedScore >= 15) {
    verdict = 'Mildly Bullish';
    tone = 'bullish';
  } else if (normalizedScore <= -45) {
    verdict = 'Strongly Bearish';
    tone = 'bearish';
  } else if (normalizedScore <= -15) {
    verdict = 'Mildly Bearish';
    tone = 'bearish';
  }

  const activeDrivers = factors
    .filter((f) => f.weight > 0)
    .map((f) => `${f.label}: ${f.reading}`)
    .join('; ');

  const explanation =
    totalWeight > 0
      ? `Composite score ${normalizedScore > 0 ? '+' : ''}${normalizedScore}/100 (${verdict}). Key drivers — ${activeDrivers}.`
      : 'Insufficient market inputs to compute a combined signal.';

  return {
    verdict,
    tone,
    score: normalizedScore,
    explanation,
    factors,
  };
}

function formatCompact(num) {
  if (!Number.isFinite(num)) return '0';
  const sign = num > 0 ? '+' : '';
  const abs = Math.abs(num);
  if (abs >= 1e7) return `${sign}${roundTo(num / 1e7, 2)}Cr`;
  if (abs >= 1e5) return `${sign}${roundTo(num / 1e5, 2)}L`;
  if (abs >= 1e3) return `${sign}${roundTo(num / 1e3, 1)}K`;
  return `${sign}${num}`;
}
