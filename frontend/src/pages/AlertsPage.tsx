import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2, Plus, Send, Trash2, AlertTriangle } from 'lucide-react';
import {
  createAlertRule,
  deleteAlertRule,
  fetchAlerts,
  sendTestTelegramAlert,
  updateAlertRule,
} from '../api/client';
import type { AlertsResponse, SymbolName } from '../types/pcr';
import { formatIstTimestamp } from '../utils/format';

interface AlertsPageProps {
  symbol: SymbolName;
}

export function AlertsPage({ symbol }: AlertsPageProps) {
  const [data, setData] = useState<AlertsResponse | null>(null);
  const [ruleSymbol, setRuleSymbol] = useState<SymbolName>(symbol);
  const [metric, setMetric] = useState<'oi_pcr' | 'volume_pcr'>('oi_pcr');
  const [condition, setCondition] = useState<'above' | 'below'>('above');
  const [threshold, setThreshold] = useState('1.30');
  const [cooldownMinutes, setCooldownMinutes] = useState('15');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchAlerts();
      setData(res);
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to load alerts',
      });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await createAlertRule({
        symbol: ruleSymbol,
        metric,
        condition,
        threshold: Number(threshold),
        cooldownMinutes: Number(cooldownMinutes) || 15,
      });
      setFeedback({ ok: true, text: 'Alert rule created.' });
      await load();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to create alert rule',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (id: number, currentEnabled: number) => {
    await updateAlertRule(id, { enabled: currentEnabled !== 1 });
    await load();
  };

  const handleDelete = async (id: number) => {
    await deleteAlertRule(id);
    await load();
  };

  const handleSendTest = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await sendTestTelegramAlert();
      if (res.ok) {
        setFeedback({ ok: true, text: 'Test Telegram message sent!' });
      } else {
        setFeedback({
          ok: false,
          text: res.error || `Telegram test status: ${res.status}`,
        });
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Telegram Bot Status */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          {data?.telegramConfigured ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-500 mt-0.5 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
          )}
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Telegram Bot Delivery:{' '}
              {data?.telegramConfigured ? 'Configured' : 'Not Configured (.env required)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {data?.telegramConfigured
                ? 'Alerts will be dispatched to your configured TELEGRAM_CHAT_ID when thresholds cross.'
                : 'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env and restart the backend to enable live Telegram messages.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSendTest}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5" />
          Send Test Alert
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Create Alert Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
      >
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
          <Bell className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          Add PCR Threshold Alert
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end text-xs">
          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Symbol</span>
            <select
              value={ruleSymbol}
              onChange={(e) => setRuleSymbol(e.target.value as SymbolName)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="NIFTY">NIFTY</option>
              <option value="BANKNIFTY">BANKNIFTY</option>
              <option value="FINNIFTY">FINNIFTY</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Metric</span>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as 'oi_pcr' | 'volume_pcr')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="oi_pcr">OI PCR</option>
              <option value="volume_pcr">Volume PCR</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Crosses</span>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as 'above' | 'below')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="above">Above (&gt;)</option>
              <option value="below">Below (&lt;)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Threshold</span>
            <input
              type="number"
              step="0.05"
              min="0.1"
              required
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Cooldown (min)</span>
            <input
              type="number"
              min="1"
              required
              value={cooldownMinutes}
              onChange={(e) => setCooldownMinutes(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </label>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 text-white px-4 py-2 text-sm font-semibold hover:bg-teal-700 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Add Alert
          </button>
        </div>
      </form>

      {/* Active Rules */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="alert-rules-caption"
        className="table-wrapper"
      >
        <table className="data-table text-xs sm:text-sm">
          <caption
            id="alert-rules-caption"
            className="text-left px-4 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800"
          >
            Configured Alert Rules ({data?.rules.length ?? 0})
          </caption>
          <thead>
            <tr className="text-slate-600 dark:text-slate-300 text-xs uppercase tracking-wider">
              <th className="text-left">Symbol</th>
              <th className="text-left">Rule</th>
              <th className="text-right">Cooldown</th>
              <th className="text-right">Last Observed</th>
              <th className="text-left">Last Triggered</th>
              <th className="text-center">Status</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {!data || data.rules.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-6 text-slate-500">
                  No alert rules configured yet.
                </td>
              </tr>
            ) : (
              data.rules.map((rule) => (
                <tr key={rule.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <th scope="row" className="text-left font-bold">
                    {rule.symbol}
                  </th>
                  <td>
                    {rule.metric === 'volume_pcr' ? 'Volume PCR' : 'OI PCR'} crosses{' '}
                    <strong>{rule.condition}</strong> <strong>{rule.threshold.toFixed(2)}</strong>
                  </td>
                  <td className="text-right">{rule.cooldown_minutes}m</td>
                  <td className="text-right">
                    {rule.last_observed_value !== null ? rule.last_observed_value.toFixed(2) : '—'}
                  </td>
                  <td>
                    {rule.last_triggered_at ? formatIstTimestamp(rule.last_triggered_at) : 'Never'}
                  </td>
                  <td className="text-center">
                    <button
                      type="button"
                      onClick={() => handleToggle(rule.id, rule.enabled)}
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold cursor-pointer ${
                        rule.enabled === 1
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {rule.enabled === 1 ? 'Active' : 'Paused'}
                    </button>
                  </td>
                  <td className="text-right">
                    <button
                      type="button"
                      onClick={() => handleDelete(rule.id)}
                      aria-label={`Delete rule ${rule.id}`}
                      className="inline-flex items-center gap-1 rounded p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Alert Delivery Logs */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="alert-logs-caption"
        className="table-wrapper"
      >
        <table className="data-table text-xs sm:text-sm">
          <caption
            id="alert-logs-caption"
            className="text-left px-4 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800"
          >
            Alert Delivery Log
          </caption>
          <thead>
            <tr className="text-slate-600 dark:text-slate-300 text-xs uppercase tracking-wider">
              <th className="text-left">Time (IST)</th>
              <th className="text-left">Symbol</th>
              <th className="text-left">Trigger</th>
              <th className="text-left">Delivery Status</th>
              <th className="text-left">Details</th>
            </tr>
          </thead>
          <tbody>
            {!data || data.logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-center py-6 text-slate-500">
                  No alert notifications logged yet.
                </td>
              </tr>
            ) : (
              data.logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <th scope="row" className="text-left font-medium">
                    {formatIstTimestamp(log.created_at)}
                  </th>
                  <td className="font-semibold">{log.symbol}</td>
                  <td>
                    {log.condition === 'test'
                      ? 'Manual Telegram Test'
                      : `${log.metric} (${log.observed_value?.toFixed(2) ?? '—'}) ${log.condition} ${log.threshold}`}
                  </td>
                  <td>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        log.status === 'SENT'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : log.status === 'SKIPPED_UNCONFIGURED'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {log.status}
                    </span>
                  </td>
                  <td className="text-xs text-slate-500 dark:text-slate-400">
                    {log.error_message || 'Delivered'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
