import { Info } from 'lucide-react';

export function DisclaimerBanner() {
  return (
    <footer className="mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60 px-4 py-3 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2.5">
      <Info className="w-4 h-4 mt-0.5 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
      <p className="leading-relaxed">
        <strong className="text-slate-800 dark:text-slate-200">Educational Disclaimer:</strong>{' '}
        This dashboard is built strictly for educational and market-research purposes and is{' '}
        <strong>not investment or trading advice</strong>. Put-Call Ratio (PCR) is a{' '}
        <strong>contrarian sentiment indicator</strong> and can stay extreme during strong trends;
        always combine it with price action, risk management, and other technical/fundamental
        signals before placing trades.
      </p>
    </footer>
  );
}
