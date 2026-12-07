export type SymbolName = 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY';

export type SentimentTone = 'bullish-strong' | 'bullish' | 'neutral' | 'bearish';

export interface SentimentVerdict {
  code: string;
  label: string;
  tone: SentimentTone;
  summary: string;
}

export interface StrikeRow {
  strikePrice: number;
  callOI: number;
  putOI: number;
  callChangeInOI: number;
  putChangeInOI: number;
  callVolume: number;
  putVolume: number;
  callLTP: number;
  putLTP: number;
  callIV: number;
  putIV: number;
  strikePcr: number | null;
  volumePcr: number | null;
}

export interface CombinedSignalFactor {
  key: string;
  label: string;
  score: number;
  weight: number;
  reading: string;
  detail: string;
}

export interface CombinedSignal {
  verdict: string;
  tone: SentimentTone;
  score: number;
  explanation: string;
  factors: CombinedSignalFactor[];
}

export interface OptionChainMetrics {
  symbol: SymbolName;
  expiry: string | null;
  expiryDates: string[];
  spotPrice: number;
  atmStrike: number | null;
  oiPcr: number | null;
  volumePcr: number | null;
  changeInOiRatio: number | null;
  totalCallOI: number;
  totalPutOI: number;
  totalCallVolume: number;
  totalPutVolume: number;
  totalCallChangeInOI: number;
  totalPutChangeInOI: number;
  support: { strikePrice: number; oi: number } | null;
  resistance: { strikePrice: number; oi: number } | null;
  maxPain: { strike: number | null; totalPayout: number };
  sentiment: SentimentVerdict;
  strikes: StrikeRow[];
  combinedSignal: CombinedSignal;
}

export interface OptionChainResponse {
  live: boolean;
  stale: boolean;
  cached?: boolean;
  fromDbCache?: boolean;
  marketOpen?: boolean;
  source: string;
  fetchedAt: string | null;
  sourceTimestamp?: string | null;
  cacheAgeMs?: number | null;
  cacheTtlMs?: number;
  indiaVix: number | null;
  priceChangePct: number | null;
  error: string | null;
  data: OptionChainMetrics | null;
}

export interface PcrSnapshot {
  id: number;
  symbol: SymbolName;
  expiry: string | null;
  spot_price: number;
  oi_pcr: number | null;
  volume_pcr: number | null;
  total_call_oi: number;
  total_put_oi: number;
  total_call_chg_oi: number;
  total_put_chg_oi: number;
  india_vix: number | null;
  support_strike: number | null;
  resistance_strike: number | null;
  max_pain_strike: number | null;
  sentiment_code: string | null;
  is_demo: number;
  created_at: string;
}

export interface HistoryResponse {
  symbol: SymbolName;
  range: string;
  count: number;
  hasDemoData: boolean;
  snapshots: PcrSnapshot[];
}

export interface BacktestRequest {
  symbol: SymbolName;
  direction: 'LONG' | 'SHORT';
  metric: 'oi_pcr' | 'volume_pcr';
  entryOperator: 'gt' | 'lt' | 'cross_above' | 'cross_below';
  entryThreshold: number;
  exitOperator: 'gt' | 'lt' | 'cross_above' | 'cross_below';
  exitThreshold: number;
  stopLossPct: number | null;
  takeProfitPct: number | null;
  initialCapital: number;
  includeDemo: boolean;
}

export interface BacktestTrade {
  id: number;
  direction: 'LONG' | 'SHORT';
  entryTime: string;
  entrySpot: number;
  entryPcr: number | null;
  exitTime: string;
  exitSpot: number;
  exitPcr: number | null;
  pnlPct: number;
  pnlAmount: number;
  exitReason: string;
  status: 'CLOSED' | 'OPEN_MTM';
}

export interface BacktestResponse {
  symbol: SymbolName;
  usesDemoData: boolean;
  summary: {
    barsEvaluated: number;
    totalTrades: number;
    winningTrades: number;
    losingTrades: number;
    winRate: number;
    initialCapital: number;
    finalCapital: number;
    totalReturnPct: number;
    totalReturnAmount: number;
    maxDrawdownPct: number;
    profitFactor: number;
    avgTradeReturnPct: number;
  };
  equityCurve: Array<{
    timestamp: string;
    equity: number;
    spotPrice: number;
    pcr: number | null;
  }>;
  trades: BacktestTrade[];
}

export interface AlertRule {
  id: number;
  symbol: SymbolName;
  metric: 'oi_pcr' | 'volume_pcr';
  condition: 'above' | 'below';
  threshold: number;
  cooldown_minutes: number;
  enabled: number;
  last_triggered_at: string | null;
  last_observed_value: number | null;
  created_at: string;
}

export interface AlertLog {
  id: number;
  rule_id: number | null;
  symbol: string;
  metric: string;
  observed_value: number | null;
  threshold: number | null;
  condition: string | null;
  message: string;
  status: string;
  error_message: string | null;
  created_at: string;
}

export interface AlertsResponse {
  telegramConfigured: boolean;
  rules: AlertRule[];
  logs: AlertLog[];
}
