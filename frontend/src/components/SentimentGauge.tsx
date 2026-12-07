import type { SentimentVerdict } from '../types/pcr';
import { toneClasses } from '../utils/format';

interface SentimentGaugeProps {
  oiPcr: number | null;
  sentiment: SentimentVerdict;
}

export function SentimentGauge({ oiPcr, sentiment }: SentimentGaugeProps) {
  const tone = toneClasses(sentiment.tone);
  // Clamp PCR scale between 0.3 and 1.7 for visual positioning
  const min = 0.3;
  const max = 1.7;
  const clamped = oiPcr !== null ? Math.min(max, Math.max(min, oiPcr)) : 1.0;
  const pct = ((clamped - min) / (max - min)) * 100;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            PCR Sentiment Meter
          </h2>
          <p className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            {sentiment.label}
          </p>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs font-bold ${tone.badge}`}>
          OI PCR: {oiPcr !== null ? oiPcr.toFixed(2) : '—'}
        </span>
      </div>

      {/* Segmented bar: <0.7 Bearish | 0.7-1.0 Neutral | 1.0-1.3 Mildly Bullish | >1.3 Strongly Bullish */}
      <div className="relative mt-4 mb-2">
        <div className="grid grid-cols-4 h-3 rounded-full overflow-hidden gap-0.5 bg-slate-200 dark:bg-slate-800">
          <div className="bg-rose-500/80" title="< 0.70 Bearish / Overbought" />
          <div className="bg-amber-400/80" title="0.70 – 1.00 Neutral" />
          <div className="bg-teal-500/80" title="1.00 – 1.30 Mildly Bullish" />
          <div className="bg-emerald-500/85" title="> 1.30 Strongly Bullish / Oversold" />
        </div>
        {oiPcr !== null && (
          <div
            className="absolute -top-1.5 w-3.5 h-6 -ml-1.75 rounded-sm bg-slate-900 dark:bg-white border-2 border-white dark:border-slate-900 shadow"
            style={{ left: `${pct}%` }}
            title={`Current OI PCR: ${oiPcr.toFixed(2)}`}
          />
        )}
      </div>

      <div className="grid grid-cols-4 text-[11px] text-slate-500 dark:text-slate-400 mt-2 text-center font-medium">
        <span>&lt; 0.70 Bearish</span>
        <span>0.70 – 1.00 Neutral</span>
        <span>1.00 – 1.30 Bullish</span>
        <span>&gt; 1.30 Strong Bull</span>
      </div>

      <p className="mt-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        {sentiment.summary}
      </p>
    </div>
  );
}
