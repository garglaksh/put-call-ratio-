# PCR Signal Dashboard

Full-stack Put-Call Ratio (PCR) & Option Chain analytics dashboard for Indian retail index options traders (**NIFTY**, **BANKNIFTY**, **FINNIFTY**).

> **Educational Disclaimer:** This project is strictly for educational and market-research purposes and is **not investment or trading advice**. PCR is a **contrarian sentiment indicator** and should always be combined with price action, risk management, and other confirmation signals.

---

## Features

1. **Live Dashboard**: OI PCR, Volume PCR, contrarian sentiment verdict (`> 1.3` Strongly Bullish/Oversold, `1.0–1.3` Mildly Bullish, `0.7–1.0` Neutral, `< 0.7` Bearish/Overbought), symbol & expiry selector, configurable auto-refresh, last-updated IST timestamp, and clear stale/error banners (never displays synthetic/fake data as live).
2. **Strike-Level View**: Call vs Put OI chart, per-strike PCR chart, Support (Highest Put OI), Resistance (Highest Call OI), Max Pain strike, and full option-chain table.
3. **History**: Background scheduler persists periodic PCR & spot snapshots in SQLite (`node:sqlite`); dual-axis PCR vs Spot Price chart with range filters and optional explicitly-labeled sample demo history for offline/after-hours testing.
4. **Combined Signal**: Blends OI/Volume PCR + Fresh OI Change Flow + India VIX + Spot Price Trend into a single weighted verdict (`-100` to `+100`) with a factor-by-factor breakdown.
5. **Backtester**: Rule builder (e.g., *Buy when OI PCR > 1.30, exit when OI PCR < 1.00* + optional SL/TP) executed against stored SQLite history, reporting Win Rate, Total Return, Max Drawdown, Profit Factor, Equity Curve, and Trade List.
6. **Telegram Alerts**: Configurable PCR threshold-crossing rules with cooldowns and Telegram Bot API dispatch + delivery logs.

---

## Architecture

```text
├── backend/
│   ├── src/
│   │   ├── pcr/          # Pure, unit-tested PCR, Max Pain & Combined Signal module
│   │   ├── providers/    # Swappable data sources (NSE cookie-jar + Kite/Fyers/Upstox adapters)
│   │   ├── db/           # SQLite (built-in node:sqlite) schema & queries
│   │   ├── backtest/     # Unit-tested rule backtesting engine
│   │   ├── alerts/       # Telegram Bot API notifier & crossing evaluator
│   │   ├── scheduler/    # Periodic snapshot & alert evaluation runner
│   │   └── routes/       # Express REST API (/api/*)
├── frontend/             # React + TypeScript + Tailwind CSS v4 + Recharts (light/dark/system)
├── .env.example
└── README.md
```

---

## Prerequisites

- **Node.js >= 22.13** (uses built-in `node:sqlite` and `node:test` — verified on Node v24)
- **npm**

---

## Setup & Running Locally

1. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Edit `.env` if you want to customize `PORT`, `CACHE_TTL_MS` (default `45000` ms), `DATA_SOURCE` (`nse`, `fyers`, `upstox`, `kite`), or add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.

2. **Install dependencies:**
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```

3. **Run unit tests (PCR calculator, Backtest engine, Cache/Stale fallback):**
   ```bash
   npm test
   ```

4. **Start backend & frontend in development:**
   - Terminal 1 (Backend on `http://localhost:4000`):
     ```bash
     npm run backend
     ```
   - Terminal 2 (Frontend on `http://localhost:5173`, proxies `/api` to `:4000`):
     ```bash
     npm run frontend
     ```

5. **Production build (optional single-server mode):**
   ```bash
   npm run build
   npm start
   ```
   Express will serve `frontend/dist` directly on `http://localhost:4000`.

6. **Separate `frontend` / `backend` branch deployment (optional):**
   - On the `frontend` branch, set `VITE_API_BASE_URL=https://<your-backend-url>` (see `frontend/.env.example`).
   - On the `backend` branch, set `CORS_ORIGIN=https://<your-frontend-url>` in `.env`.

---

## Swapping Data Sources (Broker APIs)

By default `DATA_SOURCE=nse` fetches directly from NSE India using server-side session cookies, browser headers, a 45-second cache, and exponential-backoff retries. Because NSE public endpoints can rate-limit or block non-Indian/cloud IPs, the provider layer (`backend/src/providers/`) is swappable:

- Set `DATA_SOURCE=fyers` + `FYERS_APP_ID` / `FYERS_ACCESS_TOKEN`
- Set `DATA_SOURCE=upstox` + `UPSTOX_ACCESS_TOKEN`
- Set `DATA_SOURCE=kite` + `KITE_API_KEY` / `KITE_ACCESS_TOKEN` (implement your NFO instrument mapping in `backend/src/providers/brokerAdapters.js`)

---

## Telegram Alert Setup

1. Create a bot via `@BotFather` on Telegram and copy the Bot Token.
2. Get your Chat ID (e.g., message your bot and check `https://api.telegram.org/bot<TOKEN>/getUpdates`).
3. Add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` to `.env` and restart the backend.
4. Use **Send Test Alert** on the `/alerts` page to verify delivery.
# put-call-ratio-
