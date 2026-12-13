import type {
  AlertsResponse,
  AlertRule,
  BacktestRequest,
  BacktestResponse,
  HistoryResponse,
  OptionChainResponse,
  SymbolName,
} from '../types/pcr';

const rawBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const API_BASE = rawBase ? `${rawBase}/api` : '/api';

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json();
  if (!res.ok && !('live' in (data as object))) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchOptionChain(
  symbol: SymbolName,
  expiry?: string | null,
  forceRefresh = false
): Promise<OptionChainResponse> {
  const params = new URLSearchParams({ symbol });
  if (expiry) params.set('expiry', expiry);
  if (forceRefresh) params.set('refresh', 'true');

  const res = await fetch(`${API_BASE}/option-chain?${params.toString()}`);
  // Note: 503 returns structured { live: false, error, data: null } intentionally
  if (res.status === 503) {
    return (await res.json()) as OptionChainResponse;
  }
  return parseJson<OptionChainResponse>(res);
}

export async function fetchHistory(
  symbol: SymbolName,
  range = 'all',
  includeDemo = true
): Promise<HistoryResponse> {
  const params = new URLSearchParams({
    symbol,
    range,
    includeDemo: String(includeDemo),
  });
  const res = await fetch(`${API_BASE}/history?${params.toString()}`);
  return parseJson<HistoryResponse>(res);
}

export async function triggerSnapshotNow(): Promise<void> {
  const res = await fetch(`${API_BASE}/history/snapshot`, { method: 'POST' });
  await parseJson(res);
}

export async function seedDemoHistory(symbol: SymbolName): Promise<{ inserted: number }> {
  const res = await fetch(`${API_BASE}/history/demo-seed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol }),
  });
  return parseJson<{ inserted: number }>(res);
}

export async function clearDemoHistory(symbol?: SymbolName): Promise<{ deleted: number }> {
  const query = symbol ? `?symbol=${encodeURIComponent(symbol)}` : '';
  const res = await fetch(`${API_BASE}/history/demo-seed${query}`, { method: 'DELETE' });
  return parseJson<{ deleted: number }>(res);
}

export async function runBacktestRequest(payload: BacktestRequest): Promise<BacktestResponse> {
  const res = await fetch(`${API_BASE}/backtest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<BacktestResponse>(res);
}

export async function fetchAlerts(): Promise<AlertsResponse> {
  const res = await fetch(`${API_BASE}/alerts`);
  return parseJson<AlertsResponse>(res);
}

export async function createAlertRule(payload: {
  symbol: SymbolName;
  metric: 'oi_pcr' | 'volume_pcr';
  condition: 'above' | 'below';
  threshold: number;
  cooldownMinutes: number;
}): Promise<AlertRule> {
  const res = await fetch(`${API_BASE}/alerts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<AlertRule>(res);
}

export async function updateAlertRule(
  id: number,
  patch: Partial<{ enabled: boolean }>
): Promise<AlertRule> {
  const res = await fetch(`${API_BASE}/alerts/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return parseJson<AlertRule>(res);
}

export async function deleteAlertRule(id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/alerts/${id}`, { method: 'DELETE' });
  await parseJson(res);
}

export async function sendTestTelegramAlert(): Promise<{ ok: boolean; status: string; error?: string }> {
  const res = await fetch(`${API_BASE}/alerts/test`, { method: 'POST' });
  return (await res.json()) as { ok: boolean; status: string; error?: string };
}

export async function fetchProviders(): Promise<{ active: string; available: string[] }> {
  const res = await fetch(`${API_BASE}/providers`);
  return parseJson<{ active: string; available: string[] }>(res);
}

export async function switchProvider(source: string): Promise<{ ok: boolean; active: string }> {
  const res = await fetch(`${API_BASE}/providers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source }),
  });
  return parseJson<{ ok: boolean; active: string }>(res);
}
