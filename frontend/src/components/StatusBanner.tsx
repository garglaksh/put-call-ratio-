import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Database, Moon, RefreshCw, XCircle } from 'lucide-react';
import type { OptionChainResponse } from '../types/pcr';
import { formatIstTimestamp, formatRelativeAge } from '../utils/format';

interface StatusBannerProps {
  response: OptionChainResponse | null;
  loading: boolean;
  onRetry: () => void;
}

export function StatusBanner({ response, loading, onRetry }: StatusBannerProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 5000);
    return () => clearInterval(id);
  }, []);

  if (!response && loading) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-sm flex items-center gap-2 text-slate-600 dark:text-slate-300">
        <RefreshCw className="w-4 h-4 animate-spin text-teal-600 dark:text-teal-400" />
        <span>Fetching live option chain from server…</span>
      </div>
    );
  }

  if (!response) return null;

  const isUnavailable = !response.live && !response.stale;
  const isStale = response.stale;
  const isMarketClosed = response.marketOpen === false;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs sm:text-sm">
        <div className="flex flex-wrap items-center gap-3">
          {response.live && !isMarketClosed ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              {response.cached ? 'LIVE (CACHED)' : 'LIVE'}
            </span>
          ) : response.live && isMarketClosed ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              MARKET CLOSED • LAST CLOSING DATA
            </span>
          ) : isStale ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
              {isMarketClosed || response.fromDbCache ? 'MARKET CLOSED • LAST SAVED DATA' : 'STALE CACHE'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
              <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
              FEED UNAVAILABLE
            </span>
          )}

          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>
              Last updated:{' '}
              <strong className="font-medium text-slate-900 dark:text-slate-100">
                {formatIstTimestamp(response.fetchedAt)}
              </strong>
              {response.fetchedAt ? ` (${formatRelativeAge(response.fetchedAt)})` : ''}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Database className="w-3.5 h-3.5" aria-hidden="true" />
            Source: <strong className="uppercase text-slate-700 dark:text-slate-200">{response.source}</strong>
          </span>
          {response.sourceTimestamp && (
            <span className="hidden md:inline">Exchange time: {response.sourceTimestamp}</span>
          )}
        </div>
      </div>

      {(isStale || isUnavailable) && (
        <div
          role="alert"
          className={`rounded-xl border px-4 py-3 text-sm flex flex-wrap items-start justify-between gap-3 ${
            isStale
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">
                {isStale && (isMarketClosed || response.fromDbCache)
                  ? 'Market is closed or upstream feed is unavailable — displaying the last saved option chain snapshot.'
                  : isStale
                  ? 'Live fetch failed — displaying last cached snapshot (stale data).'
                  : 'Unable to fetch live option chain and no previously saved snapshot exists — no fake data is shown.'}
              </p>
              {response.error && (
                <p className="mt-0.5 text-xs opacity-90">
                  Upstream message: {response.error}. You can retry, or configure a broker API (`DATA_SOURCE=fyers` / `upstox` / `kite`) in `.env`.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onRetry}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-current/25 bg-white/70 dark:bg-slate-900/70 px-3 py-1.5 text-xs font-semibold hover:bg-white dark:hover:bg-slate-900 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Retry Now
          </button>
        </div>
      )}
    </div>
  );
}
