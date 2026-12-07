import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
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
import type { OptionChainResponse } from '../types/pcr';
import { formatCompactIndian, formatIndianNumber } from '../utils/format';

interface StrikesPageProps {
  response: OptionChainResponse | null;
}

export function StrikesPage({ response }: StrikesPageProps) {
  const [windowRadius, setWindowRadius] = useState<number>(10);
  const data = response?.data;

  const visibleStrikes = useMemo(() => {
    if (!data?.strikes?.length) return [];
    if (windowRadius === 0) return data.strikes;

    const atm = data.atmStrike ?? data.spotPrice;
    const sorted = [...data.strikes].sort((a, b) => a.strikePrice - b.strikePrice);
    let atmIdx = sorted.findIndex((s) => s.strikePrice >= atm);
    if (atmIdx === -1) atmIdx = Math.floor(sorted.length / 2);

    const start = Math.max(0, atmIdx - windowRadius);
    const end = Math.min(sorted.length, atmIdx + windowRadius + 1);
    return sorted.slice(start, end);
  }, [data, windowRadius]);

  if (!data) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/60 p-8 text-center">
        <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
          Strike-level option chain unavailable
        </p>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Waiting for a live or cached option chain response from the server.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Key Strike Callouts & Range Filter */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-emerald-500/30 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            Support (Highest Put OI)
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
            {formatIndianNumber(data.support?.strikePrice)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Put OI: {formatCompactIndian(data.support?.oi)}
          </p>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-300">
            Resistance (Highest Call OI)
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
            {formatIndianNumber(data.resistance?.strikePrice)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Call OI: {formatCompactIndian(data.resistance?.oi)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Max Pain Strike
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
            {formatIndianNumber(data.maxPain.strike)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            ATM: {formatIndianNumber(data.atmStrike)} | Spot: {formatIndianNumber(data.spotPrice)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Strike Range Filter
          </span>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {[
              { label: 'ATM ±10', val: 10 },
              { label: 'ATM ±15', val: 15 },
              { label: 'All', val: 0 },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => setWindowRadius(opt.val)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  windowRadius === opt.val
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Call vs Put OI Chart */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-3">
            Call OI vs Put OI by Strike
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={visibleStrikes} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="strikePrice" tick={{ fontSize: 11 }} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v: number) => formatCompactIndian(v)}
                />
                <Tooltip
                  formatter={(value: number, name: string) => [formatIndianNumber(value), name]}
                  contentStyle={{
                    backgroundColor: 'var(--surface-card)',
                    borderColor: 'var(--border-color)',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Legend />
                {data.atmStrike && (
                  <ReferenceLine
                    x={data.atmStrike}
                    stroke="#0ea5e9"
                    strokeDasharray="4 4"
                    label={{ value: 'ATM', position: 'top', fontSize: 10, fill: '#0ea5e9' }}
                  />
                )}
                <Bar dataKey="callOI" name="Call OI" fill="#ef4444" radius={[3, 3, 0, 0]} />
                <Bar dataKey="putOI" name="Put OI" fill="#10b981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Per-Strike PCR Chart */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-3">
            Per-Strike Put-Call Ratio (OI)
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={visibleStrikes} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="strikePrice" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} domain={[0, 'auto']} />
                <Tooltip
                  formatter={(value: number) => [value !== null ? value.toFixed(2) : '—', 'Strike PCR']}
                  contentStyle={{
                    backgroundColor: 'var(--surface-card)',
                    borderColor: 'var(--border-color)',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <ReferenceLine y={1} stroke="#f59e0b" strokeDasharray="4 4" />
                <Line
                  type="monotone"
                  dataKey="strikePcr"
                  name="Strike PCR"
                  stroke="#14b8a6"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Responsive Strike-Level Table */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="strike-chain-caption"
        className="table-wrapper"
      >
        <table className="data-table text-xs sm:text-sm">
          <caption
            id="strike-chain-caption"
            className="text-left px-4 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800"
          >
            {data.symbol} Strike-Level Option Chain ({data.expiry || 'Nearest'})
          </caption>
          <thead>
            <tr className="text-slate-600 dark:text-slate-300 text-xs uppercase tracking-wider">
              <th className="text-right">Call OI</th>
              <th className="text-right">Call ΔOI</th>
              <th className="text-right">Call Vol</th>
              <th className="text-right">Call LTP</th>
              <th className="text-center bg-slate-200/70 dark:bg-slate-800">Strike</th>
              <th className="text-right">Put LTP</th>
              <th className="text-right">Put Vol</th>
              <th className="text-right">Put ΔOI</th>
              <th className="text-right">Put OI</th>
              <th className="text-right">Strike PCR</th>
            </tr>
          </thead>
          <tbody>
            {visibleStrikes.map((row) => {
              const isAtm = row.strikePrice === data.atmStrike;
              const isSupport = row.strikePrice === data.support?.strikePrice;
              const isResistance = row.strikePrice === data.resistance?.strikePrice;
              const isMaxPain = row.strikePrice === data.maxPain.strike;

              return (
                <tr
                  key={row.strikePrice}
                  className={
                    isAtm
                      ? 'bg-sky-500/10 font-semibold'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }
                >
                  <td className="text-right text-slate-700 dark:text-slate-300">
                    {formatIndianNumber(row.callOI)}
                    {isResistance && (
                      <span className="ml-1.5 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                        RES
                      </span>
                    )}
                  </td>
                  <td
                    className={`text-right ${
                      row.callChangeInOI >= 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {row.callChangeInOI >= 0 ? '+' : ''}
                    {formatCompactIndian(row.callChangeInOI)}
                  </td>
                  <td className="text-right text-slate-600 dark:text-slate-400">
                    {formatCompactIndian(row.callVolume)}
                  </td>
                  <td className="text-right text-slate-800 dark:text-slate-200">
                    ₹{row.callLTP.toFixed(2)}
                  </td>

                  <th
                    scope="row"
                    className="text-center font-bold bg-slate-100/80 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100"
                  >
                    {formatIndianNumber(row.strikePrice)}
                    {isAtm && (
                      <span className="ml-1 rounded bg-sky-500/20 px-1 py-0.5 text-[10px] text-sky-700 dark:text-sky-300">
                        ATM
                      </span>
                    )}
                    {isMaxPain && (
                      <span className="ml-1 rounded bg-purple-500/20 px-1 py-0.5 text-[10px] text-purple-700 dark:text-purple-300">
                        MP
                      </span>
                    )}
                  </th>

                  <td className="text-right text-slate-800 dark:text-slate-200">
                    ₹{row.putLTP.toFixed(2)}
                  </td>
                  <td className="text-right text-slate-600 dark:text-slate-400">
                    {formatCompactIndian(row.putVolume)}
                  </td>
                  <td
                    className={`text-right ${
                      row.putChangeInOI >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {row.putChangeInOI >= 0 ? '+' : ''}
                    {formatCompactIndian(row.putChangeInOI)}
                  </td>
                  <td className="text-right text-slate-700 dark:text-slate-300">
                    {formatIndianNumber(row.putOI)}
                    {isSupport && (
                      <span className="ml-1.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        SUP
                      </span>
                    )}
                  </td>
                  <td className="text-right font-semibold text-slate-900 dark:text-slate-100">
                    {row.strikePcr !== null ? row.strikePcr.toFixed(2) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
