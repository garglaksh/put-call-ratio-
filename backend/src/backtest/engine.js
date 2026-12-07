import { roundTo } from '../pcr/calculator.js';

/**
 * Evaluate a threshold rule against current & previous metric values.
 * Operators: 'gt' (>), 'lt' (<), 'cross_above', 'cross_below'
 */
export function evaluateCondition(operator, currentValue, prevValue, threshold) {
  if (!Number.isFinite(currentValue) || !Number.isFinite(threshold)) return false;

  switch (operator) {
    case 'gt':
      return currentValue > threshold;
    case 'lt':
      return currentValue < threshold;
    case 'cross_above':
      return Number.isFinite(prevValue) && prevValue <= threshold && currentValue > threshold;
    case 'cross_below':
      return Number.isFinite(prevValue) && prevValue >= threshold && currentValue < threshold;
    default:
      return false;
  }
}

/**
 * Run a deterministic rule-based backtest on stored PCR snapshots.
 *
 * @param {Array<object>} snapshots Ordered oldest -> newest
 * @param {object} rule
 * @param {string} [rule.direction='LONG'] 'LONG' | 'SHORT'
 * @param {string} [rule.metric='oi_pcr'] 'oi_pcr' | 'volume_pcr'
 * @param {string} [rule.entryOperator='gt'] 'gt' | 'lt' | 'cross_above' | 'cross_below'
 * @param {number} [rule.entryThreshold=1.3]
 * @param {string} [rule.exitOperator='lt'] 'gt' | 'lt' | 'cross_above' | 'cross_below'
 * @param {number} [rule.exitThreshold=1.0]
 * @param {number | null} [rule.stopLossPct=null] Optional stop loss % (positive number e.g. 1.5)
 * @param {number | null} [rule.takeProfitPct=null] Optional take profit % (positive number e.g. 3.0)
 * @param {number} [rule.initialCapital=100000]
 */
export function runBacktest(snapshots, rule = {}) {
  const {
    direction = 'LONG',
    metric = 'oi_pcr',
    entryOperator = 'gt',
    entryThreshold = 1.3,
    exitOperator = 'lt',
    exitThreshold = 1.0,
    stopLossPct = null,
    takeProfitPct = null,
    initialCapital = 100000,
  } = rule;

  const sorted = [...(snapshots || [])]
    .filter((s) => Number.isFinite(Number(s.spot_price ?? s.spotPrice)))
    .sort((a, b) => new Date(a.created_at || a.createdAt) - new Date(b.created_at || b.createdAt));

  if (sorted.length < 2) {
    return {
      summary: {
        barsEvaluated: sorted.length,
        totalTrades: 0,
        winningTrades: 0,
        losingTrades: 0,
        winRate: 0,
        initialCapital,
        finalCapital: initialCapital,
        totalReturnPct: 0,
        totalReturnAmount: 0,
        maxDrawdownPct: 0,
        profitFactor: 0,
        avgTradeReturnPct: 0,
      },
      equityCurve: sorted.map((s) => ({
        timestamp: s.created_at || s.createdAt,
        equity: initialCapital,
        spotPrice: Number(s.spot_price ?? s.spotPrice),
        pcr: getMetricValue(s, metric),
      })),
      trades: [],
    };
  }

  let capital = initialCapital;
  let peakEquity = initialCapital;
  let maxDrawdownPct = 0;
  let position = null;
  const trades = [];
  const equityCurve = [];

  for (let i = 0; i < sorted.length; i++) {
    const bar = sorted[i];
    const prevBar = i > 0 ? sorted[i - 1] : null;
    const timestamp = bar.created_at || bar.createdAt;
    const spot = Number(bar.spot_price ?? bar.spotPrice);
    const currMetric = getMetricValue(bar, metric);
    const prevMetric = prevBar ? getMetricValue(prevBar, metric) : null;

    if (position) {
      const unrealizedPct = computeReturnPct(direction, position.entrySpot, spot);
      let exitReason = null;

      if (stopLossPct !== null && stopLossPct > 0 && unrealizedPct <= -stopLossPct) {
        exitReason = `Stop Loss (-${stopLossPct}%)`;
      } else if (takeProfitPct !== null && takeProfitPct > 0 && unrealizedPct >= takeProfitPct) {
        exitReason = `Take Profit (+${takeProfitPct}%)`;
      } else if (evaluateCondition(exitOperator, currMetric, prevMetric, Number(exitThreshold))) {
        exitReason = `Rule Exit (${metric} ${exitOperator} ${exitThreshold})`;
      }

      if (exitReason) {
        const pnlAmount = capital * (unrealizedPct / 100);
        capital += pnlAmount;
        trades.push({
          id: trades.length + 1,
          direction,
          entryTime: position.entryTime,
          entrySpot: position.entrySpot,
          entryPcr: position.entryPcr,
          exitTime: timestamp,
          exitSpot: spot,
          exitPcr: currMetric,
          pnlPct: roundTo(unrealizedPct, 2),
          pnlAmount: roundTo(pnlAmount, 2),
          exitReason,
          status: 'CLOSED',
        });
        position = null;
      }
    } else if (evaluateCondition(entryOperator, currMetric, prevMetric, Number(entryThreshold))) {
      position = {
        entryTime: timestamp,
        entrySpot: spot,
        entryPcr: currMetric,
      };
    }

    // Mark-to-market equity for drawdown & curve
    const openPnlPct = position ? computeReturnPct(direction, position.entrySpot, spot) : 0;
    const markEquity = capital * (1 + openPnlPct / 100);
    if (markEquity > peakEquity) peakEquity = markEquity;
    const ddPct = peakEquity > 0 ? ((peakEquity - markEquity) / peakEquity) * 100 : 0;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    equityCurve.push({
      timestamp,
      equity: roundTo(markEquity, 2),
      spotPrice: spot,
      pcr: currMetric,
    });
  }

  // Close any open trade at the last available bar so user sees mark-to-market result
  if (position) {
    const lastBar = sorted[sorted.length - 1];
    const lastSpot = Number(lastBar.spot_price ?? lastBar.spotPrice);
    const lastPcr = getMetricValue(lastBar, metric);
    const pnlPct = computeReturnPct(direction, position.entrySpot, lastSpot);
    const pnlAmount = capital * (pnlPct / 100);
    capital += pnlAmount;
    trades.push({
      id: trades.length + 1,
      direction,
      entryTime: position.entryTime,
      entrySpot: position.entrySpot,
      entryPcr: position.entryPcr,
      exitTime: lastBar.created_at || lastBar.createdAt,
      exitSpot: lastSpot,
      exitPcr: lastPcr,
      pnlPct: roundTo(pnlPct, 2),
      pnlAmount: roundTo(pnlAmount, 2),
      exitReason: 'End of Backtest Window (Open MTM)',
      status: 'OPEN_MTM',
    });
  }

  const winningTrades = trades.filter((t) => t.pnlPct > 0);
  const losingTrades = trades.filter((t) => t.pnlPct <= 0);
  const grossProfit = winningTrades.reduce((sum, t) => sum + Math.max(0, t.pnlAmount), 0);
  const grossLoss = Math.abs(losingTrades.reduce((sum, t) => sum + Math.min(0, t.pnlAmount), 0));

  const totalReturnAmount = capital - initialCapital;
  const totalReturnPct = initialCapital > 0 ? (totalReturnAmount / initialCapital) * 100 : 0;
  const winRate = trades.length > 0 ? (winningTrades.length / trades.length) * 100 : 0;
  const avgTradeReturnPct =
    trades.length > 0 ? trades.reduce((acc, t) => acc + t.pnlPct, 0) / trades.length : 0;

  return {
    summary: {
      barsEvaluated: sorted.length,
      totalTrades: trades.length,
      winningTrades: winningTrades.length,
      losingTrades: losingTrades.length,
      winRate: roundTo(winRate, 2),
      initialCapital: roundTo(initialCapital, 2),
      finalCapital: roundTo(capital, 2),
      totalReturnPct: roundTo(totalReturnPct, 2),
      totalReturnAmount: roundTo(totalReturnAmount, 2),
      maxDrawdownPct: roundTo(maxDrawdownPct, 2),
      profitFactor: grossLoss > 0 ? roundTo(grossProfit / grossLoss, 2) : grossProfit > 0 ? 99.99 : 0,
      avgTradeReturnPct: roundTo(avgTradeReturnPct, 2),
    },
    equityCurve,
    trades,
  };
}

function getMetricValue(bar, metric) {
  if (metric === 'volume_pcr') {
    const val = bar.volume_pcr ?? bar.volumePcr;
    return val === null || val === undefined ? null : Number(val);
  }
  const val = bar.oi_pcr ?? bar.oiPcr;
  return val === null || val === undefined ? null : Number(val);
}

function computeReturnPct(direction, entrySpot, currentSpot) {
  if (!entrySpot) return 0;
  const rawPct = ((currentSpot - entrySpot) / entrySpot) * 100;
  return direction === 'SHORT' ? -rawPct : rawPct;
}
