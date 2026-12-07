import { RefreshCw } from 'lucide-react';
import type { SymbolName } from '../types/pcr';

const SYMBOLS: SymbolName[] = ['NIFTY', 'BANKNIFTY', 'FINNIFTY'];

interface SymbolControlsProps {
  symbol: SymbolName;
  onSymbolChange: (s: SymbolName) => void;
  expiry: string | null;
  expiryDates: string[];
  onExpiryChange: (expiry: string) => void;
  autoRefreshSec: number;
  onAutoRefreshChange: (sec: number) => void;
  onManualRefresh: () => void;
  loading: boolean;
}

export function SymbolControls({
  symbol,
  onSymbolChange,
  expiry,
  expiryDates,
  onExpiryChange,
  autoRefreshSec,
  onAutoRefreshChange,
  onManualRefresh,
  loading,
}: SymbolControlsProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
      {/* Symbol segmented selector */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
          Index
        </span>
        <div
          role="group"
          aria-label="Select Index Symbol"
          className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1"
        >
          {SYMBOLS.map((s) => {
            const active = s === symbol;
            return (
              <button
                key={s}
                type="button"
                onClick={() => onSymbolChange(s)}
                aria-pressed={active}
                className={`rounded-md px-3 py-1.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {s}
              </button>
            );
          })}
        </div>
      </div>

      {/* Expiry + Auto-Refresh + Refresh button */}
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-medium">Expiry:</span>
          <select
            value={expiry || ''}
            onChange={(e) => onExpiryChange(e.target.value)}
            disabled={expiryDates.length === 0}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 disabled:opacity-50"
          >
            {expiryDates.length === 0 ? (
              <option value="">Nearest</option>
            ) : (
              expiryDates.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))
            )}
          </select>
        </label>

        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-medium">Auto:</span>
          <select
            value={autoRefreshSec}
            onChange={(e) => onAutoRefreshChange(Number(e.target.value))}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100"
          >
            <option value={30}>30s</option>
            <option value={45}>45s</option>
            <option value={60}>60s</option>
            <option value={0}>Off</option>
          </select>
        </label>

        <button
          type="button"
          onClick={onManualRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 py-1.5 text-xs sm:text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>
    </div>
  );
}
