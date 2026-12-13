import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { Activity, BarChart2, Bell, FlaskConical, History, LayoutDashboard } from 'lucide-react';
import { fetchOptionChain } from './api/client';
import type { OptionChainResponse, SymbolName } from './types/pcr';
import { ThemeToggle } from './components/ThemeToggle';
import { SymbolControls } from './components/SymbolControls';
import { StatusBanner } from './components/StatusBanner';
import { DisclaimerBanner } from './components/DisclaimerBanner';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const StrikesPage = lazy(() =>
  import('./pages/StrikesPage').then((m) => ({ default: m.StrikesPage }))
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const BacktestPage = lazy(() =>
  import('./pages/BacktestPage').then((m) => ({ default: m.BacktestPage }))
);
const AlertsPage = lazy(() =>
  import('./pages/AlertsPage').then((m) => ({ default: m.AlertsPage }))
);

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', Icon: LayoutDashboard },
  { to: '/strikes', label: 'Strikes', Icon: BarChart2 },
  { to: '/history', label: 'History', Icon: History },
  { to: '/backtest', label: 'Backtest', Icon: FlaskConical },
  { to: '/alerts', label: 'Alerts', Icon: Bell },
];

function DashboardShell() {
  const [symbol, setSymbol] = useState<SymbolName>('NIFTY');
  const [expiry, setExpiry] = useState<string | null>(null);
  const [autoRefreshSec, setAutoRefreshSec] = useState<number>(45);
  const [response, setResponse] = useState<OptionChainResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const loadOptionChain = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      try {
        const res = await fetchOptionChain(symbol, expiry, forceRefresh);
        setResponse(res);
        // Sync active expiry returned by backend when switching symbols
        if (res.data?.expiry && res.data.expiry !== expiry) {
          setExpiry(res.data.expiry);
        }
      } catch (err) {
        setResponse({
          live: false,
          stale: false,
          source: 'nse',
          fetchedAt: null,
          indiaVix: null,
          priceChangePct: null,
          error: err instanceof Error ? err.message : 'Network error connecting to backend API',
          data: null,
        });
      } finally {
        setLoading(false);
      }
    },
    [symbol, expiry]
  );

  // Reset expiry when symbol changes
  const handleSymbolChange = (nextSymbol: SymbolName) => {
    setSymbol(nextSymbol);
    setExpiry(null);
  };

  useEffect(() => {
    loadOptionChain(false);
  }, [loadOptionChain]);

  useEffect(() => {
    if (autoRefreshSec <= 0) return;
    const id = setInterval(() => {
      loadOptionChain(false);
    }, autoRefreshSec * 1000);
    return () => clearInterval(id);
  }, [autoRefreshSec, loadOptionChain]);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header & Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shadow-xs">
              <Activity className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100 leading-none">
                PCR Signal Dashboard
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                NSE Index Options • Contrarian Sentiment &amp; Backtester
              </p>
            </div>
          </div>

          <nav aria-label="Primary" className="flex flex-wrap items-center gap-1 order-3 lg:order-2 w-full lg:w-auto">
            {NAV_ITEMS.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-teal-600/15 text-teal-700 dark:text-teal-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`
                }
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="order-2 lg:order-3">
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-4">
        <SymbolControls
          symbol={symbol}
          onSymbolChange={handleSymbolChange}
          expiry={expiry}
          expiryDates={response?.data?.expiryDates || []}
          onExpiryChange={(next) => setExpiry(next)}
          autoRefreshSec={autoRefreshSec}
          onAutoRefreshChange={setAutoRefreshSec}
          onManualRefresh={() => loadOptionChain(true)}
          loading={loading}
        />

        <StatusBanner
          response={response}
          loading={loading}
          onRetry={() => loadOptionChain(true)}
        />

        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              Loading view…
            </div>
          }
        >
          <Routes>
            <Route path="/" element={<DashboardPage response={response} />} />
            <Route path="/strikes" element={<StrikesPage response={response} />} />
            <Route path="/history" element={<HistoryPage symbol={symbol} />} />
            <Route path="/backtest" element={<BacktestPage symbol={symbol} />} />
            <Route path="/alerts" element={<AlertsPage symbol={symbol} />} />
          </Routes>
        </Suspense>

        <DisclaimerBanner />
      </main>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <DashboardShell />
    </BrowserRouter>
  );
}

export default App;
