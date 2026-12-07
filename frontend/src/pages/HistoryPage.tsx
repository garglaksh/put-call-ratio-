import { useCallback, useEffect, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Camera, FlaskConical, Trash2 } from 'lucide-react';
import {
  clearDemoHistory,
  fetchHistory,
  seedDemoHistory,
  triggerSnapshotNow,
} from '../api/client';
import type { HistoryResponse, SymbolName } from '../types/pcr';
import { formatIndianNumber, formatIstShort, formatIstTimestamp } from '../utils/format';

interface HistoryPageProps {
  symbol: SymbolName;
}

export function HistoryPage({ symbol }: HistoryPageProps) {
  const [range, setRange] = useState('all');
  const [includeDemo, setIncludeDemo] = useState(true);
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchHistory(symbol, range, includeDemo);
      setHistory(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load history');
    } finally {
      setLoading(false);
    }
  }, [symbol, range, includeDemo]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCaptureNow = async () => {
    setBusyAction(true);
    try {
      await triggerSnapshotNow();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Snapshot capture failed');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSeedDemo = async () => {
    setBusyAction(true);
    try {
      await seedDemoHistory(symbol);
      setIncludeDemo(true);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to seed sample history');
    } finally {
      setBusyAction(false);
    }
  };

  const handleClearDemo = async () => {
    setBusyAction(true);
    try {
      await clearDemoHistory(symbol);
      await load();
    } finally {
      setBusyAction(false);
    }
  };

  const chartData = (history?.snapshots || []).map((s) => ({
    ...s,
    label: formatIstShort(s.created_at),
  }));

  return (
    <div className="space-y-5">
      {/* Controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Range
          </span>
          {['1h', '1d', '1w', '1m', 'all'].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold uppercase cursor-pointer ${
                range === r
                  ? 'bg-teal-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {r}
            </button>
          ))}

          <label className="ml-2 inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeDemo}
              onChange={(e) => setIncludeDemo(e.target.checked)}
              className="rounded"
            />
            Include Sample Demo Bars
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCaptureNow}
            disabled={busyAction}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Camera className="w-3.5 h-3.5" />
            Capture Snapshot Now
          </button>

          <button
            type="button"
            onClick={handleSeedDemo}
            disabled={busyAction}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Load Sample History
          </button>

          {history?.hasDemoData && (
            <button
              type="button"
              onClick={handleClearDemo}
              disabled={busyAction}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Sample
            </button>
          )}
        </div>
      </div>

      {history?.hasDemoData && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
          <strong>Sample History Active:</strong> Charts and tables below include clearly labeled{' '}
          <code>SAMPLE</code> snapshots generated for offline/after-hours evaluation of History &amp;
          Backtester. Live snapshots saved by the scheduler are marked <code>LIVE</code>.
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Dual Axis Chart */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {symbol} — OI PCR &amp; Volume PCR vs Spot Price
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {loading ? 'Loading…' : `${chartData.length} snapshots`}
          </span>
        </div>

        {chartData.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-center text-sm text-slate-500 dark:text-slate-400">
            <p>No snapshots stored yet for {symbol}.</p>
            <p className="mt-1 text-xs">
              The background scheduler captures live snapshots automatically, or click{' '}
              <strong>Load Sample History</strong> above to test charts and backtesting immediately.
            </p>
          </div>
        ) : (
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={24} />
                <YAxis
                  yAxisId="pcr"
                  domain={['auto', 'auto']}
                  tick={{ fontSize: 11 }}
                  label={{ value: 'PCR', angle: -90, position: 'insideLeft', fontSize: 11 }}
                />
                <YAxis
                  yAxisId="spot"
                  orientation="right"
                  domain={['auto', 'auto']}
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v: number) => formatIndianNumber(v)}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--surface-card)',
                    borderColor: 'var(--border-color)',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Legend />
                <ReferenceLine yAxisId="pcr" y={1.3} stroke="#10b981" strokeDasharray="4 4" />
                <ReferenceLine yAxisId="pcr" y={0.7} stroke="#ef4444" strokeDasharray="4 4" />
                <Line
                  yAxisId="pcr"
                  type="monotone"
                  dataKey="oi_pcr"
                  name="OI PCR"
                  stroke="#0d9488"
                  strokeWidth={2.2}
                  dot={false}
                />
                <Line
                  yAxisId="pcr"
                  type="monotone"
                  dataKey="volume_pcr"
                  name="Volume PCR"
                  stroke="#6366f1"
                  strokeWidth={1.6}
                  strokeDasharray="4 2"
                  dot={false}
                />
                <Line
                  yAxisId="spot"
                  type="monotone"
                  dataKey="spot_price"
                  name="Spot Price"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Snapshot Table */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="history-table-caption"
        className="table-wrapper"
      >
        <table className="data-table text-xs sm:text-sm">
          <caption
            id="history-table-caption"
            className="text-left px-4 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800"
          >
            Stored PCR Snapshots ({symbol})
          </caption>
          <thead>
            <tr className="text-slate-600 dark:text-slate-300 text-xs uppercase tracking-wider">
              <th className="text-left">Time (IST)</th>
              <th className="text-center">Type</th>
              <th className="text-right">Spot</th>
              <th className="text-right">OI PCR</th>
              <th className="text-right">Vol PCR</th>
              <th className="text-right">Support</th>
              <th className="text-right">Resistance</th>
              <th className="text-right">Max Pain</th>
              <th className="text-right">VIX</th>
            </tr>
          </thead>
          <tbody>
            {[...chartData].reverse().slice(0, 100).map((row) => (
              <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <th scope="row" className="text-left font-medium text-slate-800 dark:text-slate-200">
                  {formatIstTimestamp(row.created_at)}
                </th>
                <td className="text-center">
                  {row.is_demo === 1 ? (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                      SAMPLE
                    </span>
                  ) : (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      LIVE
                    </span>
                  )}
                </td>
                <td className="text-right font-semibold">{formatIndianNumber(row.spot_price)}</td>
                <td className="text-right font-bold text-teal-600 dark:text-teal-400">
                  {row.oi_pcr !== null ? row.oi_pcr.toFixed(2) : '—'}
                </td>
                <td className="text-right">
                  {row.volume_pcr !== null ? row.volume_pcr.toFixed(2) : '—'}
                </td>
                <td className="text-right">{formatIndianNumber(row.support_strike)}</td>
                <td className="text-right">{formatIndianNumber(row.resistance_strike)}</td>
                <td className="text-right">{formatIndianNumber(row.max_pain_strike)}</td>
                <td className="text-right">
                  {row.india_vix !== null ? row.india_vix.toFixed(2) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
