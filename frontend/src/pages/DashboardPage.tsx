import { ArrowDownRight, ArrowUpRight, Shield, Target, Activity, Layers } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { OptionChainResponse } from '../types/pcr';
import { formatCompactIndian, formatIndianNumber, toneClasses } from '../utils/format';
import { SentimentGauge } from '../components/SentimentGauge';
import { CombinedSignalCard } from '../components/CombinedSignalCard';

interface DashboardPageProps {
  response: OptionChainResponse | null;
}

export function DashboardPage({ response }: DashboardPageProps) {
  const data = response?.data;

  if (!data) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/60 p-8 text-center">
        <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
          No live option chain data available right now
        </p>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          See the status banner above for the upstream response. You can still explore{' '}
          <Link to="/history" className="text-teal-600 dark:text-teal-400 underline font-medium">
            History
          </Link>
          ,{' '}
          <Link to="/backtest" className="text-teal-600 dark:text-teal-400 underline font-medium">
            Backtester
          </Link>
          , or{' '}
          <Link to="/alerts" className="text-teal-600 dark:text-teal-400 underline font-medium">
            Alerts
          </Link>
          .
        </p>
      </div>
    );
  }

  const tone = toneClasses(data.sentiment.tone);
  const priceChangePct = response?.priceChangePct;

  return (
    <div className="space-y-5">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* OI PCR */}
        <div className={`rounded-xl border ${tone.border} bg-white dark:bg-slate-900 p-4`}>
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>OI PCR (Put / Call OI)</span>
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${tone.badge}`}>
              {data.sentiment.label}
            </span>
          </div>
          <p className={`mt-2 text-3xl font-extrabold tabular-nums ${tone.text}`}>
            {data.oiPcr !== null ? data.oiPcr.toFixed(2) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Put OI {formatCompactIndian(data.totalPutOI)} / Call OI{' '}
            {formatCompactIndian(data.totalCallOI)}
          </p>
        </div>

        {/* Volume PCR */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Volume PCR</span>
            <span className="text-[11px] uppercase tracking-wider">Intraday Flow</span>
          </div>
          <p className="mt-2 text-3xl font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
            {data.volumePcr !== null ? data.volumePcr.toFixed(2) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Put Vol {formatCompactIndian(data.totalPutVolume)} / Call Vol{' '}
            {formatCompactIndian(data.totalCallVolume)}
          </p>
        </div>

        {/* Spot Price & ATM */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{data.symbol} Spot Price</span>
            {priceChangePct !== null && (
              <span
                className={`inline-flex items-center gap-0.5 font-semibold ${
                  priceChangePct >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {priceChangePct >= 0 ? (
                  <ArrowUpRight className="w-3.5 h-3.5" />
                ) : (
                  <ArrowDownRight className="w-3.5 h-3.5" />
                )}
                {priceChangePct >= 0 ? '+' : ''}
                {priceChangePct.toFixed(2)}%
              </span>
            )}
          </div>
          <p className="mt-2 text-3xl font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
            {formatIndianNumber(data.spotPrice)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            ATM Strike: <strong>{formatIndianNumber(data.atmStrike)}</strong> | Expiry:{' '}
            <strong>{data.expiry || '—'}</strong>
          </p>
        </div>

        {/* India VIX & Max Pain */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>India VIX &amp; Max Pain</span>
            <Activity className="w-3.5 h-3.5" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
            {response?.indiaVix !== null && response?.indiaVix !== undefined
              ? response.indiaVix.toFixed(2)
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Max Pain: <strong>{formatIndianNumber(data.maxPain.strike)}</strong>
          </p>
        </div>
      </div>

      {/* Sentiment Meter + Key Levels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <SentimentGauge oiPcr={data.oiPcr} sentiment={data.sentiment} />
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-3">
              OI Key Levels
            </h2>
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <Shield className="w-4 h-4" />
                  Support (Max Put OI)
                </span>
                <div className="text-right">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatIndianNumber(data.support?.strikePrice)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {formatCompactIndian(data.support?.oi)} OI
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-rose-500/10 border border-rose-500/20 px-3 py-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  <Target className="w-4 h-4" />
                  Resistance (Max Call OI)
                </span>
                <div className="text-right">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatIndianNumber(data.resistance?.strikePrice)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {formatCompactIndian(data.resistance?.oi)} OI
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3 py-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Layers className="w-4 h-4" />
                  Max Pain Strike
                </span>
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatIndianNumber(data.maxPain.strike)}
                </span>
              </div>
            </div>
          </div>

          <Link
            to="/strikes"
            className="mt-4 block text-center rounded-lg border border-slate-200 dark:border-slate-700 py-2 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            Inspect Full Strike Chain →
          </Link>
        </div>
      </div>

      {/* Feature 4: Combined Multi-Factor Signal */}
      <CombinedSignalCard signal={data.combinedSignal} />
    </div>
  );
}
