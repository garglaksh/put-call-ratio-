import { config } from '../config.js';
import { db } from '../db/database.js';
import { roundTo } from '../pcr/calculator.js';

export function isTelegramConfigured() {
  return Boolean(config.telegram.botToken && config.telegram.chatId);
}

/**
 * Send a formatted message via Telegram Bot API.
 */
export async function sendTelegramMessage(text) {
  if (!isTelegramConfigured()) {
    return {
      ok: false,
      status: 'SKIPPED_UNCONFIGURED',
      error: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not set in .env',
    };
  }

  try {
    const url = `https://api.telegram.org/bot${config.telegram.botToken}/sendMessage`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: config.telegram.chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(8000),
    });

    const data = await res.json();
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        status: 'FAILED',
        error: data.description || `Telegram HTTP ${res.status}`,
      };
    }

    return { ok: true, status: 'SENT', error: null };
  } catch (err) {
    return {
      ok: false,
      status: 'FAILED',
      error: err.message,
    };
  }
}

/**
 * Evaluate all enabled alert rules for a newly fetched live snapshot.
 * Triggers only when the PCR crosses the configured threshold and cooldown has elapsed.
 */
export async function evaluateAlertsForMetrics(
  metrics,
  { store = db, sender = sendTelegramMessage } = {}
) {
  if (!metrics || !metrics.symbol) return [];

  const rules = store
    .listAlertRules()
    .filter((r) => r.enabled === 1 && r.symbol === metrics.symbol.toUpperCase());

  const triggered = [];

  for (const rule of rules) {
    const observedValue =
      rule.metric === 'volume_pcr' ? metrics.volumePcr : metrics.oiPcr;

    if (observedValue === null || !Number.isFinite(observedValue)) {
      continue;
    }

    const prevValue =
      rule.last_observed_value !== null && rule.last_observed_value !== undefined
        ? Number(rule.last_observed_value)
        : null;

    let crossed = false;
    if (rule.condition === 'above') {
      crossed = observedValue > rule.threshold && (prevValue === null || prevValue <= rule.threshold);
    } else if (rule.condition === 'below') {
      crossed = observedValue < rule.threshold && (prevValue === null || prevValue >= rule.threshold);
    }

    // Check cooldown
    let cooldownActive = false;
    if (rule.last_triggered_at) {
      const elapsedMs = Date.now() - new Date(rule.last_triggered_at).getTime();
      if (elapsedMs < rule.cooldown_minutes * 60 * 1000) {
        cooldownActive = true;
      }
    }

    if (crossed && !cooldownActive) {
      const metricLabel = rule.metric === 'volume_pcr' ? 'Volume PCR' : 'OI PCR';
      const directionWord = rule.condition === 'above' ? 'crossed ABOVE' : 'crossed BELOW';
      const message =
        `<b>PCR Signal Alert: ${metrics.symbol}</b>\n` +
        `${metricLabel} ${directionWord} <b>${rule.threshold}</b>\n` +
        `Current ${metricLabel}: <b>${roundTo(observedValue, 2)}</b>\n` +
        `Spot: <b>${metrics.spotPrice}</b> | Sentiment: <b>${metrics.sentiment?.label || 'N/A'}</b>\n` +
        `Support: ${metrics.support?.strikePrice ?? '—'} | Resistance: ${metrics.resistance?.strikePrice ?? '—'}\n` +
        `<i>Educational alert — not investment advice.</i>`;

      const delivery = await sender(message);
      const nowIso = new Date().toISOString();

      store.insertAlertLog({
        ruleId: rule.id,
        symbol: metrics.symbol,
        metric: rule.metric,
        observedValue: roundTo(observedValue, 4),
        threshold: rule.threshold,
        condition: rule.condition,
        message,
        status: delivery.status,
        errorMessage: delivery.error,
      });

      store.updateAlertObservation(rule.id, observedValue, nowIso);
      triggered.push({ ruleId: rule.id, delivery, observedValue });
    } else {
      store.updateAlertObservation(rule.id, observedValue, null);
    }
  }

  return triggered;
}
