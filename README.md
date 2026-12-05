# 📈 Stock Transaction Tracker

An Apple-style, dark-only React web app (with anime.js motion) for tracking your stock portfolio. Upload a CSV of
your trades and get live prices from Yahoo Finance, holdings with unrealized P/L,
allocation pie charts, a GitHub-style investment activity heatmap, cash tracking in
USD + THB, per-ticker notes & tags, a position-sizing simulator, and professional
performance analytics (TWR / MWR, risk stats, dividends) benchmarked against QQQ and VOO.

Built for Google Sheets CSV exports with **Thai-language headers and dates**
(e.g. `31/กรกฎาคม/2023`), but generic English CSVs work too. Explanations on the
Performance tab are written in Thai.

## Features

- **CSV import** — drag & drop your trade history; parsed entirely in the browser
  - Header detected by name (not position), works with English and Thai headers
  - Thai month names (มกราคม–ธันวาคม) and Buddhist-era years supported
  - Google Sheets exports with extra summary columns are handled automatically
  - Actions: `Buy`, `Sell`, `Split`
- **Add / edit / delete transactions** in the UI — a form with all fields; **Invested**
  auto-computes as `Total paid − Fee`. Changes save to `data/transactions.json` and
  recompute everything.
- **Live prices** — current value and unrealized P/L from Yahoo Finance quotes
  (with automatic fallback to CSV snapshot values when the server is unavailable)
- **Summary cards** (always visible): current value, **Net invested** (buys − sells),
  and unrealized P/L in $ and %
- **Apple-style dark UI** — left sidebar navigation (Activity / Holdings / Performance /
  Simulate), SF system font, rounded cards, segmented controls, Apple system colors
- **Motion (anime.js)** — page transitions, count-up summary numbers, donut slices that
  sweep in, chart lines that draw left → right, cascading table rows, a rippling
  heatmap, and an elastic selection pill in the sidebar. Respects the OS
  "Reduce motion" setting.

### Activity tab
- **Investment heatmap** — GitHub contributions-style pixel grid of **buys** per day
  (sells and split re-adds excluded), one pixel per day, green intensity = USD invested,
  year selector buttons, hover tooltip with the exact amount
- **Transactions table** — add/edit/delete rows; filter (ticker, action, note search);
  **click headers to sort**, **drag headers to reorder** (layout remembered). Columns:
  Date, Ticker, Action, Price, Shares, Total paid, Fee, Invested, Note, Actions

### Holdings tab
- **Holdings table** — price with day change, shares, current value, avg invested/share,
  invested, unrealized P/L ($ and %), and an editable **Tags** column. Click headers to
  sort, drag to reorder (remembered).
- **Cash** — enter USD and THB balances; THB is converted at the live exchange rate.
  Saved to `data/cash.json`
- **Allocation pies** — by invested, by current price, and **by tag**, slices sorted by
  %, with a total in the donut center. Each ticker (plus a gold **CASH** slice) is
  toggleable via checkboxes; the tag pie normalizes the selected tags to 100%.
- **Notes per ticker** — free-text note for each holding, saved to `data/note.json`
- **Tags per ticker** — add/edit/delete tags inline in the Tags column (comma-separated),
  saved to `data/tag.json`; drive the "Allocation by tag" chart

### Performance tab
- **Portfolio value over time** — line chart of your portfolio vs Net invested vs
  mirrored QQQ/VOO, with a range selector (All / YTD / 6M / 3M / specific year),
  hover cursor + dots, and a day/month/year x-axis
- **Overall returns** — MWR (money-weighted, XIRR, annualized) and TWR (time-weighted,
  cumulative + annualized), with a Thai explainer box (คำอธิบาย)
- **Risk** — max drawdown, annualized volatility, best/worst day
- **Performance by year (TWR)** — your portfolio vs QQQ vs VOO per calendar year
  (current year marked YTD)
- **What-if benchmark** — every buy/sell mirrored into QQQ and VOO at that day's close
  (same dates, same dollars): net invested, value today, profit, return, and MWR
- **Dividends received (estimated)** — collapsible per-year boxes with a per-stock
  breakdown and grand total
- All explanatory notes on this tab are in **Thai**

### Simulate tab
Position-sizing calculator with two modes (toggle at the top):
- **New buy → weight** — enter ticker + price + shares (or Total paid) + fee; see the
  resulting portfolio weight and a full before/after dilution table
- **Target weight → buy** — enter ticker + target % + price + fee; it solves how many
  shares / dollars you need to buy to hit that weight
- **Fee** input toggles between **% or $**; **Invested + Fee = Total paid** is shown
- Purchases are **funded from your cash** — cash drops by Total paid, the portfolio
  total only changes by the fee. If the buy exceeds your cash, it warns how much more
  you'd need.

### Persistence
- Transactions → `data/transactions.json` (restored on next visit)
- Cash → `data/cash.json` · Notes → `data/note.json` · Tags → `data/tag.json`
- Historical price series → cached in `data/history/` for 12 hours
- UI preferences (column order & sort, pie/tag filters, chart range, sim mode,
  active tab) are remembered in the browser via localStorage

## Getting started

```bash
npm install
npm run dev      # → http://localhost:3000 (Vite + hot reload, served through Express)
```

Production build:

```bash
npm start        # vite build → dist/, then serves dist/ + the API
```

Use a different port:

```bash
PORT=8080 npm run dev
```

Then open the app, drop your CSV on the upload zone, and you're done.
The app needs the local server (for live prices, persistence and the Performance tab).

## CSV format

The parser scans the first 10 rows for a header row and matches columns by name.
Only **date**, **ticker**, and **action** are required; everything else is optional.

| Column | Accepted header names (examples) |
|---|---|
| Date *(required)* | `Date`, `วันที่` |
| Ticker *(required)* | `Ticker`, `Symbol`, `ชื่อหุ้น` |
| Action *(required)* | `Action`, `Side`, `Type` — values `Buy` / `Sell` / `Split` |
| Price | `Price`, `ราคาตอนที่ซื้อ/ขาย (USD)` |
| Shares | `Shares`, `Qty`, `Quantity`, `จำนวนหุ้น` |
| Total paid | `Amount`, `Total paid`, `ราคาที่จ่าย (USD)` |
| Fee | `Fee`, `Commission`, `ค่าธรรมเนียม (USD)` |
| Invested | `Cost`, `Invested`, `ต้นทุน (USD)` |
| Note | `Note`, `Memo`, `หมายเหตุ` |

> The UI labels the `Amount` field **Total paid** and the `Cost` field **Invested**, but
> the parser still accepts the original header names for compatibility.

Dates accept `DD/MM/YYYY`, `YYYY-MM-DD`, English month names, and Thai month
names with Buddhist-era years (e.g. `31/กรกฎาคม/2566`).

## Project structure

```
portfolio-tracker/
├── index.html          # Vite entry
├── vite.config.js
├── src/
│   ├── main.jsx, App.jsx        # app state, data loading, page switching
│   ├── styles.css               # Apple-style dark theme
│   ├── hooks/anime.js           # anime.js + React glue (useAnime, useCountUp)
│   ├── components/              # Sidebar, Dropzone, Donut, shared bits (icons, cards…)
│   ├── pages/                   # Activity, Holdings, Performance, Simulate
│   └── lib/                     # pure logic: CSV parsing, portfolio, performance, simulator, API
├── server.js           # Express server: API + Vite (dev) or dist/ (prod)
├── data/               # saved portfolio, cash, notes, tags, price cache — gitignored
│   ├── transactions.json
│   ├── cash.json
│   ├── note.json
│   ├── tag.json
│   └── history/<SYM>.json
├── csv/                # your CSV exports (gitignored)
└── package.json
```

## API

The Express server ([server.js](server.js)) exposes:

| Endpoint | Description |
|---|---|
| `GET /api/quotes?symbols=VOO,MSFT` | Live quotes from Yahoo Finance (library first, public chart endpoint as fallback when rate-limited). Also serves the `THB=X` exchange rate. |
| `GET /api/history?symbol=VOO&from=2023-07-24` | Daily dividend/split-adjusted closes + dividend events since `from`, cached in `data/history/` for 12 hours. |
| `GET` / `POST /api/transactions` | Load / save the parsed portfolio (`data/transactions.json`). Snapshot fields (`curValue`, `pl`) are stripped on save. |
| `GET` / `POST /api/cash` | Load / save cash balances (`data/cash.json`, `{ USD, THB }`). |
| `GET` / `POST /api/notes` | Load / save per-ticker notes (`data/note.json`, `{ TICKER: "note" }`). |
| `GET` / `POST /api/tags` | Load / save per-ticker tags (`data/tag.json`, `{ TICKER: "tag1, tag2" }`). |

## How the numbers are calculated

- **Invested (cost basis)** per ticker = Σ Invested of buys − Σ Invested of sells
  (splits carry the basis over)
- **Net invested** (summary card & chart line) = Σ Buy **Total paid** − Σ real **Sell
  proceeds**. Split rows are excluded, and a Sell sharing its day and ticker with a
  Split is treated as a split artifact and also skipped. Sell proceeds are estimated as
  `price × shares` (the source sheet doesn't record actual proceeds).
- **Current value** = live price × shares held
- **Unrealized P/L** = current value − invested (open positions only; realized gains
  from past sells are not included)
- **TWR** = daily-linked growth factors `V_t / (V_{t-1} + flow_t)` over every trading
  day since the first purchase; yearly figures link only that year's days
- **MWR** = XIRR over dated cash flows (buys negative, sell proceeds positive, today's
  portfolio value terminal), solved by bisection
- **Benchmarks** mirror every cash flow into QQQ/VOO at that day's adjusted close —
  all sells included — so the QQQ/VOO comparison stays a fair like-for-like
- **Risk**: max drawdown = worst peak-to-bottom drop of the deposit-neutral TWR index;
  volatility = stdev of daily returns × √252
- **Dividends** = shares held on each ex-dividend date × dividend per share (from Yahoo
  history); shown separately because the return figures already include dividends via
  adjusted prices
- **Simulator** funds a buy from cash: cash drops by Total paid, so the portfolio total
  only shrinks by the fee (or grows by any shortfall you'd have to add). Target-weight
  mode solves the required buy by bisection.

**Approximations:** sell proceeds are estimated as `price × shares`; positions held
through a stock split are valued approximately before the split date (Yahoo's history is
retroactively split-adjusted). Weekend trades roll to the next trading session.

## Theme & motion

A single dark theme modeled on Apple's dark appearance (system backgrounds, separators,
systemBlue accent, green/red P&L). Color tokens live in `:root` in
[src/styles.css](src/styles.css); chart/pie colors are in
[src/lib/portfolio.js](src/lib/portfolio.js). Animations use
[anime.js v4](https://animejs.com) through `useAnime()` in
[src/hooks/anime.js](src/hooks/anime.js), which wraps `createScope` so every animation
is cleaned up when a component re-renders or unmounts.

## Privacy

Your trade data never leaves your machine: the CSV is parsed in the browser, saved
only to the local `data/` folder (gitignored along with `csv/`), and the only outbound
requests are ticker symbols sent to Yahoo Finance for prices.
