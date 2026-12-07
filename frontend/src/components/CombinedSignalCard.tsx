import { Activity, BarChart3, Gauge, TrendingUp } from 'lucide-react';
import type { CombinedSignal } from '../types/pcr';
import { toneClasses } from '../utils/format';

interface CombinedSignalCardProps {
  signal: CombinedSignal;
}

const ICONS: Record<string, typeof Activity> = {
  pcr: Gauge,
  oiChange: BarChart3,
  vix: Activity,
  priceTrend: TrendingUp,
};

export function CombinedSignalCard({ signal }: CombinedSignalCardProps) {
  const tone = toneClasses(signal.tone);

  return (
    <section
      aria-labelledby="combined-signal-heading"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2
            id="combined-signal-heading"
            className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
          >
            Combined Multi-Factor Signal
          </h2>
          <div className="flex items-center gap-3 mt-1">
            <span className={`text-2xl font-bold ${tone.text}`}>{signal.verdict}</span>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${tone.badge}`}>
              Score: {signal.score > 0 ? '+' : ''}
              {signal.score} / 100
            </span>
          </div>
        </div>
      </div>

      <p className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 rounded-lg p-3 mb-4">
        {signal.explanation}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {signal.factors.map((factor) => {
          const Icon = ICONS[factor.key] || Activity;
          const scoreColor =
            factor.score > 0.15
              ? 'text-emerald-600 dark:text-emerald-400'
              : factor.score < -0.15
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-amber-600 dark:text-amber-400';

          return (
            <div
              key={factor.key}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3"
            >
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {factor.label}
                </span>
                <span>Wt {factor.weight}%</span>
              </div>
              <p className={`text-sm font-bold ${scoreColor}`}>{factor.reading}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{factor.detail}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
