import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FlaskConical, Play } from 'lucide-react';
import { runBacktestRequest, seedDemoHistory } from '../api/client';
import type { BacktestRequest, BacktestResponse, SymbolName } from '../types/pcr';
import { formatIndianNumber, formatInr, formatIstShort, formatIstTimestamp } from '../utils/format';

interface BacktestPageProps {
  symbol: SymbolName;
}

export function BacktestPage({ symbol }: BacktestPageProps) {
  const [form, setForm] = useState<Omit<BacktestRequest, 'symbol'>>({
    direction: 'LONG',
    metric: 'oi_pcr',
    entryOperator: 'gt',
    entryThreshold: 1.3,
    exitOperator: 'lt',
    exitThreshold: 1.0,
    stopLossPct: 1.5,
    takeProfitPct: 3.0,
    initialCapital: 100000,
    includeDemo: true,
  });

  const [result, setResult] = useState<BacktestResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRun = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setRunning(true);
    setError(null);
    try {
      const res = await runBacktestRequest({ symbol, ...form });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest failed');
    } finally {
      setRunning(false);
    }
  };

  const handleSeedAndRun = async () => {
    setRunning(true);
    setError(null);
    try {
      await seedDemoHistory(symbol);
      const res = await runBacktestRequest({ symbol, ...form, includeDemo: true });
      setForm((f) => ({ ...f, includeDemo: true }));
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to seed & backtest');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Rule Builder Form */}
      <form
        onSubmit={handleRun}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              PCR Rule Backtester — {symbol}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Example: Buy when OI PCR &gt; 1.30, exit when OI PCR &lt; 1.00. Runs on stored SQLite
              snapshots.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSeedAndRun}
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              Load Sample &amp; Run
            </button>
            <button
              type="submit"
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 text-white px-4 py-2 text-xs font-semibold hover:bg-teal-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? 'Running…' : 'Run Backtest'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Direction</span>
            <select
              value={form.direction}
              onChange={(e) => setForm({ ...form, direction: e.target.value as 'LONG' | 'SHORT' })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="LONG">LONG (Buy Index)</option>
              <option value="SHORT">SHORT (Sell Index)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">PCR Metric</span>
            <select
              value={form.metric}
              onChange={(e) =>
                setForm({ ...form, metric: e.target.value as 'oi_pcr' | 'volume_pcr' })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="oi_pcr">OI PCR</option>
              <option value="volume_pcr">Volume PCR</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Entry Rule</span>
            <div className="flex gap-1.5">
              <select
                value={form.entryOperator}
                onChange={(e) =>
                  setForm({
                    ...form,
                    entryOperator: e.target.value as BacktestRequest['entryOperator'],
                  })
                }
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-2 text-sm"
              >
                <option value="gt">&gt; Above</option>
                <option value="lt">&lt; Below</option>
                <option value="cross_above">Crosses Above</option>
                <option value="cross_below">Crosses Below</option>
              </select>
              <input
                type="number"
                step="0.05"
                value={form.entryThreshold}
                onChange={(e) => setForm({ ...form, entryThreshold: Number(e.target.value) })}
                className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-sm"
              />
            </div>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Exit Rule</span>
            <div className="flex gap-1.5">
              <select
                value={form.exitOperator}
                onChange={(e) =>
                  setForm({
                    ...form,
                    exitOperator: e.target.value as BacktestRequest['exitOperator'],
                  })
                }
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-2 text-sm"
              >
                <option value="lt">&lt; Below</option>
                <option value="gt">&gt; Above</option>
                <option value="cross_below">Crosses Below</option>
                <option value="cross_above">Crosses Above</option>
              </select>
              <input
                type="number"
                step="0.05"
                value={form.exitThreshold}
                onChange={(e) => setForm({ ...form, exitThreshold: Number(e.target.value) })}
                className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-sm"
              />
            </div>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Stop Loss % (Optional)
            </span>
            <input
              type="number"
              step="0.1"
              min="0"
              value={form.stopLossPct ?? ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  stopLossPct: e.target.value === '' ? null : Number(e.target.value),
                })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Take Profit % (Optional)
            </span>
            <input
              type="number"
              step="0.1"
              min="0"
              value={form.takeProfitPct ?? ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  takeProfitPct: e.target.value === '' ? null : Number(e.target.value),
                })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Initial Capital (₹)
            </span>
            <input
              type="number"
              step="10000"
              min="1000"
              value={form.initialCapital}
              onChange={(e) => setForm({ ...form, initialCapital: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </label>

          <label className="flex items-center gap-2 pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={form.includeDemo}
              onChange={(e) => setForm({ ...form, includeDemo: e.target.checked })}
              className="rounded"
            />
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Include Sample Demo Bars
            </span>
          </label>
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && (
        <>
          {result.usesDemoData && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
              Note: Backtest includes sample demo history bars alongside any live captured bars.
            </div>
          )}

          {result.summary.barsEvaluated < 2 && (
            <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-sm text-slate-600 dark:text-slate-300">
              Only {result.summary.barsEvaluated} stored snapshot(s) found for {symbol}. Let the
              scheduler collect more live snapshots or click{' '}
              <strong>Load Sample &amp; Run</strong> above to test with sample bars.
            </div>
          )}

          {/* Metrics Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Win Rate</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900 dark:text-slate-100">
                {result.summary.winRate.toFixed(1)}%
              </p>
              <p className="text-[11px] text-slate-500">
                {result.summary.winningTrades}W / {result.summary.losingTrades}L
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Return</p>
              <p
                className={`mt-1 text-xl font-extrabold ${
                  result.summary.totalReturnPct >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {result.summary.totalReturnPct >= 0 ? '+' : ''}
                {result.summary.totalReturnPct.toFixed(2)}%
              </p>
              <p className="text-[11px] text-slate-500">
                {formatInr(result.summary.totalReturnAmount)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Max Drawdown</p>
              <p className="mt-1 text-xl font-extrabold text-rose-600 dark:text-rose-400">
                -{result.summary.maxDrawdownPct.toFixed(2)}%
              </p>
              <p className="text-[11px] text-slate-500">Peak-to-trough</p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Final Capital</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900 dark:text-slate-100">
                {formatInr(result.summary.finalCapital)}
              </p>
              <p className="text-[11px] text-slate-500">
                Start {formatInr(result.summary.initialCapital)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Profit Factor</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900 dark:text-slate-100">
                {result.summary.profitFactor.toFixed(2)}
              </p>
              <p className="text-[11px] text-slate-500">
                Avg trade {result.summary.avgTradeReturnPct.toFixed(2)}%
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Trades</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900 dark:text-slate-100">
                {result.summary.totalTrades}
              </p>
              <p className="text-[11px] text-slate-500">
                {result.summary.barsEvaluated} bars checked
              </p>
            </div>
          </div>

          {/* Equity Curve */}
          {result.equityCurve.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-3">
                Simulated Equity Curve
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={result.equityCurve.map((p) => ({
                      ...p,
                      label: formatIstShort(p.timestamp),
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={24} />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 11 }}
                      tickFormatter={(v: number) => formatInr(v)}
                    />
                    <Tooltip
                      formatter={(value: number) => [formatInr(value), 'Equity']}
                      contentStyle={{
                        backgroundColor: 'var(--surface-card)',
                        borderColor: 'var(--border-color)',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="equity"
                      stroke="#0d9488"
                      fill="#14b8a6"
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Trade List Table */}
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="backtest-trades-caption"
            className="table-wrapper"
          >
            <table className="data-table text-xs sm:text-sm">
              <caption
                id="backtest-trades-caption"
                className="text-left px-4 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800"
              >
                Simulated Trade List ({result.trades.length} trades)
              </caption>
              <thead>
                <tr className="text-slate-600 dark:text-slate-300 text-xs uppercase tracking-wider">
                  <th className="text-left">#</th>
                  <th className="text-left">Entry Time</th>
                  <th className="text-right">Entry Spot</th>
                  <th className="text-right">Entry PCR</th>
                  <th className="text-left">Exit Time</th>
                  <th className="text-right">Exit Spot</th>
                  <th className="text-right">Exit PCR</th>
                  <th className="text-right">P&amp;L %</th>
                  <th className="text-right">P&amp;L (₹)</th>
                  <th className="text-left">Exit Reason</th>
                </tr>
              </thead>
              <tbody>
                {result.trades.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="text-center py-6 text-slate-500">
                      No trades triggered for the selected rules on stored history.
                    </td>
                  </tr>
                ) : (
                  result.trades.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <th scope="row" className="text-left font-bold">
                        {t.id}
                      </th>
                      <td>{formatIstTimestamp(t.entryTime)}</td>
                      <td className="text-right">{formatIndianNumber(t.entrySpot)}</td>
                      <td className="text-right">
                        {t.entryPcr !== null ? t.entryPcr.toFixed(2) : '—'}
                      </td>
                      <td>{formatIstTimestamp(t.exitTime)}</td>
                      <td className="text-right">{formatIndianNumber(t.exitSpot)}</td>
                      <td className="text-right">
                        {t.exitPcr !== null ? t.exitPcr.toFixed(2) : '—'}
                      </td>
                      <td
                        className={`text-right font-bold ${
                          t.pnlPct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {t.pnlPct >= 0 ? '+' : ''}
                        {t.pnlPct.toFixed(2)}%
                      </td>
                      <td
                        className={`text-right font-semibold ${
                          t.pnlAmount >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatInr(t.pnlAmount)}
                      </td>
                      <td className="text-left text-xs text-slate-600 dark:text-slate-400">
                        {t.exitReason}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
