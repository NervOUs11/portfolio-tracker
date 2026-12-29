# 📈 Stock Transaction Tracker

An Apple-style, dark-only React web app (with anime.js motion) for tracking **several portfolios** of
**stocks, ETFs, Thai mutual funds and crypto**, bought in **THB or USD**. Upload a CSV of
your trades (or enter them by hand) and get live prices (Yahoo Finance + Finnomena for Thai fund NAVs), holdings with unrealized P/L,
allocation pie charts, a GitHub-style investment activity heatmap, cash tracking in
USD + THB, per-ticker notes & tags, a position-sizing simulator, and professional
performance analytics (TWR / MWR, risk stats, dividends) benchmarked against QQQ and VOO.

Built for Google Sheets CSV exports with **Thai-language headers and dates**
(e.g. `31/กรกฎาคม/2023`), but generic English CSVs work too. Explanations on the
Performance tab are written in Thai.

## Features

- **Multiple portfolios** — create, rename and delete portfolios from the sidebar; each has its own
  transactions, its share of the cash wallet and its display currency. An existing single-portfolio install is migrated
  automatically into a stored portfolio on first start.
- **Main = all portfolios combined** — the first entry in the sidebar is not a stored portfolio but
  every portfolio added together: transactions, holdings (same ticker merged), cash, performance and
  the simulator. Each transaction shows which portfolio it belongs to, and the table can be filtered
  by portfolio. Adding or editing a transaction on Main asks for its portfolio (changing it moves the
  row) and saves only the portfolios that changed. Cash is the whole cash wallet (unallocated cash
  included); CSV import goes into a single portfolio. Main's display currency is remembered separately.
- **Cash wallet** — the **Cash** entry in the sidebar holds all your cash as plain balances in any of
  THB, USD, EUR, GBP, JPY, CNY, HKD, SGD, AUD, CHF and KRW (no history, just the amounts), valued at
  live Yahoo rates (`EURTHB=X`…). Below the balances, each portfolio gets a **share (%) of each
  currency**, set separately (e.g. 40% of the THB and all of the USD). The shares of a currency can't
  add up to more than 100%; the rest stays **unallocated**. "+ rest" gives a portfolio everything not
  yet allocated of that currency. Deleting a portfolio returns its share to unallocated.
- **Asset types** — Stock, ETF, Thai fund, Crypto per transaction
  - Stocks / ETFs: Yahoo ticker (`AAPL`, `VOO`; Thai stocks with `.BK`, e.g. `PTT.BK`)
  - Crypto: `BTC`, `ETH`… (priced as `BTC-USD` on Yahoo)
  - Thai mutual funds: the fund code, e.g. `K-USA-A(A)`, `SCBS&P500` (daily NAV from Finnomena)
  - Older transactions without a type are classified Stock / ETF / Crypto from the live quote
- **THB or USD per trade** — every transaction records the currency it was paid in, plus an optional
  FX rate (THB per USD). Leave it empty to use that day's market rate (Yahoo `THB=X`).
- **Show in USD or THB** — a toggle at the top of each page; all totals, charts, performance and the
  simulator convert into it (past trades at their trade-date rate, current values at today's rate).
  Above the toggle, the live **USD/THB rate** (Yahoo `THB=X`) is shown with the time it was fetched;
  its ↻ button fetches it again (so does "Refresh prices"). If a fetch fails, the last rate is kept.
- **CSV import** — drag & drop your trade history; parsed entirely in the browser
  - Header detected by name (not position), works with English and Thai headers
  - Thai month names (มกราคม–ธันวาคม) and Buddhist-era years supported
  - Google Sheets exports with extra summary columns are handled automatically
  - Actions: `Buy`, `Sell`, `Split`
- **Add / edit / delete transactions** in the UI — a form with all fields; **Invested**
  auto-computes as `Total paid − Fee`. Changes save to the portfolio's `transactions.json` and
  recompute everything.
- **Live prices** — current value and unrealized P/L from Yahoo Finance quotes
  (with automatic fallback to CSV snapshot values when the server is unavailable)
- **Summary cards** (always visible): current value, **Net invested** (buys − sells),
  and unrealized P/L in $ and %
- **Apple-style dark UI** — left sidebar navigation (Activity / Holdings / Performance /
  Simulate), rounded cards, segmented controls, Apple system colors
- **Motion (anime.js)** — page transitions, count-up summary numbers, donut slices that
  sweep in, chart lines that draw left → right, cascading table rows, a rippling
  heatmap, a split-flap board between the Portfolio and Insight modes (click to skip), and a selection highlight in
  the sidebar (its animation is set in Settings; with None the mode scene is off too). Respects the OS
  "Reduce motion" setting.

### Insight mode
The **Portfolio / Insight** toggle at the top of the sidebar switches between your portfolios and a page about one stock or
ETF. The sidebar lists the stocks and ETFs on the Watchlist page of the open portfolio (held ones included) and the last
ones opened, and any other can be searched for. The ticker detail drawer also links here.
It has a page for each subject, chosen in the sidebar:
- **Overview** — live price and chart (every 2 minutes on 1D, 15 minutes on 5D, 30 minutes on 1M, hourly on 3M, in the
  exchange's time; daily closes from 6M to 5Y), **At a glance** (short factual lines in Thai, not a recommendation) and the profile
- **Key figures** — valuation (free cash flow yield included), profitability, financial health, 52-week range and dividend; for an ETF its costs and returns.
  **P/E over time** shows the P/E at the end of past fiscal years and quarters (3–4 years, as far as Yahoo goes) and their median
- **Financials** — revenue, net income, free cash flow and more, by fiscal year or quarter, and the trend of the margins
- **Analysts & earnings** — price targets, ratings, and earnings per share against estimates
- **Holdings** — an ETF's top holdings and sectors, in place of the company pages
- **News** — the latest headlines
- **Compare** — the open stock beside up to three others: valuation, fair value (from the Valuation page, with your own inputs),
  profitability, growth and debt
- **Valuation** — a share price from one of two DCFs, chosen at the top of the page:
  - **EPS and P/E**: every year's EPS plus a terminal value (the last EPS × the P/E expected then), discounted at the return you
    want. EPS and P/E (today's, at most 20) start from Yahoo's figures. All earnings count as the shareholder's, so companies that
    must reinvest a lot come out too high
  - **Free cash flow and WACC**: the textbook one, for the whole company. Free cash flow before interest, plus a terminal value
    that grows at a steady rate forever (2.5%), discounted at the WACC; then plus cash, less debt and minority interest, over the
    number of shares. The WACC is worked out from beta (kept within 0.5–2), the 10-year US yield, a market premium of 5% (an
    assumption), interest paid and the tax rate, or typed in. Statements in another currency are converted at today's rate. It
    doesn't suit banks and insurers, and a year of heavy investment gives a low price; the page says so
  - Shared by both: growth holds for 5 years (from the revenue of the last years), then fades to 2.5%; a timeframe of 3, 5 or 10
    years and a margin of safety (25%). Figures of the company are kept per stock, the rest is the same for all stocks
  - The fields sit under the part of the sum they drive, and one price scale shows the parts, the margin and the price now. Below
    it: every year and what it is worth today, how the terminal value is worked out, the sum, prices under other assumptions and
    where each number comes from. Not available for funds. It is a calculation from assumptions, not a recommendation
- Yahoo's answers are saved, also across restarts: statements for 24 hours, ratios and analysts for 6, news for 1. ↻ next to
  "Company data from …" fetches them again; when Yahoo doesn't answer, the saved figures stay
- Everything comes from Yahoo Finance in the stock's own currency, and "–" means Yahoo has no figure. News is rare for Thai
  stocks. Ratios that would mix two currencies (e.g. TSM) are left out, as are the company figures of an ETF's
  depositary receipt, which are the issuer's

### Activity tab
- **Investment heatmap** — GitHub contributions-style pixel grid, one pixel per day: **buys green,
  sells red**; a day with both is a green|red bar split by each side's share of the money moved.
  Intensity = money moved that day (buys + sells); a **split** adds a purple corner dot. Year
  selector buttons, hover tooltip with the day's buys, sells and splits
- **Transactions table** — add/edit/delete rows; filter (ticker, asset type, action, note search);
  **click headers to sort**, **drag headers to reorder** (layout remembered). Columns:
  Date, Ticker, Type, Action, Price, Units, Total paid, Fee, Invested, Note, Actions — money columns
  are shown in the currency the trade was paid in

### Holdings tab
- **Holdings table** — price with day change, shares, current value, avg invested/share,
  invested, unrealized P/L ($ and %), and an editable **Tags** column. Click headers to
  sort, drag to reorder (remembered).
- **Cash** — under the holdings: the portfolio's share of the cash wallet, per currency and in total (Main: the whole
  wallet); edited on the Cash page
- **Allocation** — one card that turns like a cube between four views: **Invested**, **Current value**,
  **Asset type** (Stock / ETF / Thai fund / Crypto / Cash) and **Tags**. A large donut with the total in
  the center and a legend grid below; click a legend row to hide or show it (a gold **CASH** slice is
  included); the tag view normalizes the selected tags to 100%.
- **Target allocation** — on Current value, Asset type and Tags, **Set targets** gives each row a
  target % (or "Use current mix"). With **Auto-adjust** on, typing in one row locks it and the unlocked rows share the rest in
  proportion, so the total stays 100%. A thin outer ring shows the target mix and each row its drift in
  percentage points (amber at 5pp or more). **Reach the targets by** Buy only / Sell only / Buy and sell shows what
  each row would take, and the new money needed when only buying; Simulate → Rebalance uses the same choice.
  Saved per portfolio to `data/targets.json`
- **PNG export** — the **PNG** button saves the Allocation view on screen (donut + legend) as an image
- **Realized P/L** — a summary card plus a panel listing every sale with proceeds, cost basis and
  P/L, filterable by year. Uses the **average cost** method (see below)
- **Ticker detail** — click a ticker (Holdings or Watchlist) to open a drawer with its price chart
  (All / YTD / 1Y / 6M / 3M / a single year) marked with every buy (B, below the line), sell (S, above it) and split — trades close together share a
  badge with their count, position stats, realized P/L, note, tags
  and its trades
- **Watchlist** (own sidebar page) — every held ticker plus tickers you watch without owning, with live
  price, today's move and a per-ticker note (saved on blur to `data/note.json`; the list to `data/watchlist.json`).
  **Buy at / Sell at** prices show how far the price still has to move and light the row up once it is reached
  (checked while the app is open; saved to `data/price_targets.json`)
- **Tags per ticker** — add/edit/delete tags inline in the Tags column (comma-separated),
  saved to `data/tag.json`; drive the "Allocation by tag" chart

### Performance tab
- **Streak** — how many trading days in a row the portfolio has closed up or down, with a picture that levels up each day, the
  last 7 sessions, and the longest up and down streaks. From daily TWR returns, so deposits and
  withdrawals don't count; flat days (0.00%) neither extend nor break a streak
- **Portfolio value over time** — line chart of your portfolio vs Net invested vs
  mirrored QQQ/VOO, with a range selector (All / YTD / 6M / 3M / specific year),
  hover cursor + dots, and a day/month/year x-axis. The **PNG** button saves the chart, with a legend
  of the visible series and their latest values, as an image
- **Overall returns** — MWR (money-weighted, XIRR, annualized) and TWR (time-weighted,
  cumulative + annualized), with a Thai explainer box (คำอธิบาย)
- **What moved the portfolio** — each ticker's P/L in the chosen range (price + dividends before tax), its contribution
  in percentage points and its own return, sold positions included
- **Risk** — max drawdown, annualized volatility, best/worst day
- **Performance by year (TWR)** — your portfolio vs QQQ vs VOO per calendar year
  (current year marked YTD)
- **What-if benchmark** — every buy/sell mirrored into QQQ and VOO at that day's close
  (same dates, same dollars): net invested, value today, profit, return, and MWR
- **Dividends received (estimated)** — on their own Dividends page, per year, month and ticker, **after or before
  withholding tax** (rates editable: 15% US / foreign, 10% Thai stocks by default, remembered in the browser)
- **Next 12 months** — expected dividends, yield now and yield on cost, if every payment of the last 12 months
  repeats a year later for the units held now
- All explanatory notes on this tab are in **Thai**

### Simulate tab
Position-sizing calculator with three modes (toggle at the top):
- **New buy or sell → weight** — per row: Buy or Sell, ticker + price + shares (or the total) + fee; see
  the trades, the cash left and a full before/after weight table. For a sell the total is what you
  receive after the fee; it can't exceed the shares you hold ("all" fills them in)
- **Target weight → trades** — enter ticker + target % + price + fee; it solves how many
  shares / dollars you need to buy or sell to hit that weight
- **Rebalance** — uses the targets saved on Holdings → Allocation (by ticker or asset type) and the new money you add to
  work out what to trade. **Buy only** gets as close to the targets as the money allows without selling; **Sell only**
  raises the cash you ask for from what is furthest above target, or just trims what is above it; **Buy and sell** hits them. Rows with no target are left alone; a cash target makes cash part of the plan
- **Fee** input toggles between **% or $**; a buy's total includes it, a sell's total is after it
- Trades **settle through your cash** — buys are paid from it and sells go back into it, so the portfolio
  total only changes by the fee (and by the difference when you sell at another price than the live
  one). If the cash isn't enough, it warns how much more you'd need.

### Settings (sidebar)
Opens a drawer next to the app; every change applies and is saved at once.
- **Theme** — seven dark (Default, Crimson, Copper, Indigo, Lagoon, Nebula, Velvet) and four light (Lilac, Matcha,
  Sand, Sorbet). The text, profit / loss, tag and sidebar
  highlight colors change with it, except the ones you picked yourself
- **Special** — extras on top of any theme (Velvet + Jihanki, say). **Jihanki 自販株** shows your holdings in a Japanese
  vending machine on the Holdings page, with a switch back to the table: a can is a stock, a bottle an ETF, a carton a Thai
  fund and a slim can crypto, with あったかい (hot) under what is worth more than it cost and つめたい (cold) under what is worth
  less. Pick one for its figures; filter and sort beside the machine, the coins switch the currency, and the change tray (おつり) is
  your cash. Allocation becomes a fridge of 100 packs, each 1% (with targets: dashed packs are still to buy, those in the
  door are above target), with a switch back to the chart. **Customize pack** changes the picked one: text or emoji, colors, pattern and shape, or the design of another
  pack you changed; it is saved as you go and used in every portfolio.
  **Poker** lays your holdings out as cards on a poker table instead (one extra at a time): ♠ is a stock, ♥ an ETF, ♦ crypto and
  ♣ a Thai fund, and the largest holding of each is its ace, the next its king and so on (jokers after the two). Pick a card for
  its figures; the chips switch the currency and hold your cash. **Card art** under the table has eight styles: Gold deco,
  Classic, Woodblock, Khon, Bull and bear, Bauhaus, Celestial and Pixel. Allocation becomes a dealer's tray of 100 chips, each 1%
  (with targets: a line marks the target and dashed chips are still to buy), with a switch back to the chart
- **Colors** — pick your own main text, link, profit, loss, buy / sell / split, asset type and tag colors, each with a
  reset to the theme's color. They also color the matching charts and heatmaps
- **Sidebar** — for the selected portfolio and the selected menu item separately: a color (eight presets, the theme's own two, or
  custom; Cash stays yellow) and a style (tint, solid, outline, glow, line, glass). How the highlight moves when
  switching (pixel wipe, slide, stretch, bounce, fade, none) and its effect at rest (pixel dust, shine, breathe,
  none). Also the sidebar's surface
- **Cards** — the surface of every card: solid (default), clear, frosted, liquid, satin, smoked, amber, pearl,
  obsidian, chrome or aluminium. In a light theme the glass ones turn light and the others stay dark; the glass ones add a soft glow behind the page
- **Text** — font size from 85% to 130% (chart labels keep their size) and nine fonts, loaded from Google Fonts when
  needed (Pixelify Sans has no Thai letters, so Thai uses the system font)
- **Charts** — one chart style for every chart in the app (allocation, portfolio value, drawdown, ticker prices,
  dividends, goals, heatmaps, progress bars and the Insight and Valuation pages): classic, thin, bold, rounded or pixel. On long ranges pixel draws
  one closing value per few days, and benchmarks as smaller pixels on top; tooltips still read every day
- **Streak** — five pixel-art themes (Fire/Water, Sky/Deep sea, Growth/Decay, Riches/Broke, Bull/Bear), chosen
  separately for up and down days. Each has 7 levels: one more day in a row moves to the next level, 7 days
  and more stay on the last. The sprites are in `src/lib/streakSprites.js`

### Backup & export (sidebar)
- **Full backup** — one `.json` file with every portfolio, transaction, the cash wallet, notes, tags,
  watchlist, goals, targets and buy / sell prices
- **Restore** — replaces all data with a backup file after a confirmation; the current data is first
  saved to `data/backups/before-restore-<time>.json`, so a restore can be undone
- **Transactions as CSV** — the current view's transactions (Main adds a Portfolio column), with
  headers the importer reads back and a BOM so Excel shows Thai text

### Persistence
- Portfolio list → `data/portfolios.json`
- Per portfolio → `data/portfolios/<id>/transactions.json`
- Cash wallet (balances + each portfolio's share of each currency; older files with one share for all currencies still load) → `data/cash_wallet.json`. On first start it is
  built from the portfolios' old `cash.json` files (added up, shares per currency); those files are left as they were
- Notes → `data/note.json` · Tags → `data/tag.json` · Watchlist → `data/watchlist.json` (shared by all portfolios, keyed by ticker)
- Changed vending machine packs → `data/pack_custom.json` (same)
- Allocation targets → `data/targets.json` (`{ <portfolio id>: { ticker, type, tag } }`)
- Historical price series (incl. `THB=X` and fund NAVs) → cached in `data/history_cache/` for 12 hours
- Company data of the Insight mode → cached in `data/insight_cache/`
- Thai fund code → id index → `data/fund-list.json` (refreshed daily)
- UI preferences (everything in Settings, column order & sort, pie/tag filters, chart range, sim mode,
  active tab, active portfolio) are remembered in the browser via localStorage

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

Keep the data somewhere else (e.g. to try things without touching your own):

```bash
DATA_DIR=/path/to/folder npm run dev
```

Run the tests of the calculations (no network or data needed):

```bash
npm test
```

Then open the app, drop your CSV on the upload zone, and you're done.
The app needs the local server (for live prices, persistence and the Performance tab).

## CSV format

The parser scans the first 10 rows for a header row and matches columns by name (case-insensitive).
The header row is the first one that has a **date**, **ticker** and **action** column; everything
else is optional. Reading stops at the first gap of empty columns, so a summary block pasted to the
right of the data is ignored.

| Column | A header matches when it… | Examples |
|---|---|---|
| Date *(required)* | starts with `date`, or contains `วันที่` | `Date`, `วันที่ซื้อ` |
| Ticker *(required)* | contains `ticker`, `symbol`, `stock`, `ชื่อหุ้น` or `ชื่อ` | `Ticker`, `Symbol`, `ชื่อหุ้น` |
| Asset type | starts with `asset`, or contains `asset type`, `ประเภทสินทรัพย์` or `สินทรัพย์` — values `stock` / `etf` / `fund` (`กองทุน`) / `crypto` | `Asset type`, `ประเภทสินทรัพย์` |
| Currency | is exactly `Currency` or `CCY`, or contains `สกุลเงิน` — values `USD` / `THB` (`บาท`, `$` also work) | `Currency`, `สกุลเงิน` |
| FX rate | starts with `fx`, or contains `exchange rate` or `อัตราแลกเปลี่ยน` — THB per USD | `FX`, `Exchange rate` |
| Action *(required)* | contains `action`, `side`, `type` or `ประเภท` — values `Buy` / `Sell` / `Split`, any case | `Action`, `Side`, `ประเภท` |
| Price | starts with `price`, or contains `ราคา` or `NAVตอนที่` | `Price`, `ราคาตอนที่ซื้อ/ขาย (USD)`, `NAVตอนที่ซื้อ` |
| Units | contains `shares`, `quantity`, `qty`, `units`, `จำนวนหุ้น` or `จำนวนหน่วย` | `Shares`, `Units`, `จำนวนหน่วย` |
| Total paid | starts with `amount`, or contains `total paid` or `ราคาที่จ่าย` | `Amount`, `Total paid`, `ราคาที่จ่าย (USD)` |
| Fee | contains `fee`, `commission` or `ค่าธรรมเนียม` | `Fee`, `ค่าธรรมเนียม (USD)` |
| Invested | starts with `cost` or `invested`, or is `ต้นทุน` / starts with `ต้นทุน (` (any spacing) | `Cost`, `Invested`, `ต้นทุน (บาท)` |
| Note | contains `note`, `memo` or `หมายเหตุ` | `Note`, `หมายเหตุ` |
| Split ratio | contains `split ratio` or `อัตราส่วน`, or is exactly `Ratio` — on Split rows, `4:1`, `4/1`, `4 for 1`, `1:10` (reverse) | `Split ratio` |

How the matching works, and what to watch for:

- **Each header is tried against the fields in the order of this table and goes to the first one
  it matches that isn't taken yet; when several columns match a field, the leftmost wins. `Asset type` / `ประเภทสินทรัพย์` are checked before Action, so they don't
  become the action column.
- **Any header containing `ราคา` can become Price.** The first such column in the file is Price,
  so put the price column **before** `ราคาที่จ่าย` — otherwise the amount paid is read as the price.
- **On a Sell row**, Total paid is the amount received and Invested the net proceeds (received − fee).
- **Currency**: without a Currency column, the currency named in any money header (Price, Total
  paid, Invested or Fee — e.g. `ต้นทุน (บาท)`, `ราคาที่จ่าย (USD)`; `THB`/`บาท` → THB) applies to
  every row; else USD (corrected to THB for tickers found on SET in the review step).
- Current value (`มูลค่าปัจจุบัน`, `Current value`, `Market value`) and P/L (`P/L`, `Profit`,
  `กำไร/ขาดทุน (USD…`) columns are recognized but not saved — they're recomputed from live prices.
- Other columns are ignored, including the `Portfolio` column of the app's own CSV export.

**Splits** — a Split row gets its ratio, in this order:
1. the **Split ratio** column, when the row has one (the app's own CSV export writes it);
2. a **Sell + Split pair** on the same day (the Google-Sheet way: sell the old units, "buy" the new
   ones) becomes one Split row with ratio = new units ÷ old units, checked against Yahoo;
3. otherwise the ratio of the split **Yahoo lists for that ticker within 7 days of the row's date**
   (the date moves to Yahoo's). A ticker with no suffix is also tried as a Thai stock (`PTT` →
   `PTT.BK`). Thai funds and crypto have no split history there.

The review screen lists every split and where its ratio came from. A Split row with no ratio, no
pair and nothing found on Yahoo is imported without a ratio (it changes no units) and flagged, so
you can set the ratio on the Activity page.

**Choose what each ticker is** — after a CSV is parsed, a review screen lists every ticker before
anything is saved. Each one is looked up as every kind of asset it could be — a US/global listing
(`AAPL`), a Thai stock (`PTT` → `PTT.BK`), a coin (`BTC` → `BTC-USD`) and a Thai fund code — and the
best match is preselected: the CSV's own asset type / currency when given, otherwise the listing
whose price is closest to the price in the CSV. You confirm or change the **asset type** (and
**US / Thailand** for stocks and ETFs) per ticker; the "Price now" column shows what each choice is
priced at, and choices with no live price are flagged. Thai stocks are saved as `TICKER.BK`, and
Thai stocks / funds are imported as paid in THB when the CSV doesn't state a currency.

**Adding a CSV to a portfolio that already has data** ("Add a CSV to this portfolio" in the sidebar)
adds only the new rows. A row counts as already there when its date, ticker, action, units and price
(a split: date, ticker and ratio) match a saved one — then the **saved version is kept** and the CSV
row is skipped. Identical rows are counted, so two identical buys in the CSV against one saved add one.
Tickers already in the portfolio are preselected as they are saved (e.g. `PTT` → the saved `PTT.BK`),
and the review shows how many rows are new and how many are skipped before you import.

**Stock splits** are stored as one `Split` row with a ratio: `splitTo : splitFrom` (4:1 means each
unit becomes 4; a 1:10 reverse split is 1:10). Units are multiplied, the cost basis is unchanged and
no money moves. Exports that record a split as a **Sell + Split pair** (same ticker and day) are
converted on import: the pair is removed and replaced by one ratio row (ratio = new units ÷ sold
units). The ratio and date are checked against Yahoo's split history: a split within 7 days with a
matching ratio is marked ✓ and Yahoo's exact ratio and date are used. Saved data with old pairs is
converted the same way when it loads. In the Add/Edit form, choosing **Split** swaps the money
fields for a **Split ratio (new : old)** input.

Dates accept `DD/MM/YYYY`, `YYYY-MM-DD`, English month names, and Thai month
names with Buddhist-era years (e.g. `31/กรกฎาคม/2566`).

## Project structure

```
portfolio-tracker/
├── index.html          # Vite entry
├── vite.config.js
├── src/
│   ├── main.jsx, App.jsx        # app state, data loading, page switching
│   ├── styles.css               # color themes and all styles
│   ├── hooks/anime.js           # anime.js + React glue (useAnime, useCountUp)
│   ├── components/              # Sidebar, Settings, chart shapes, Dropzone, shared bits (icons, cards…)
│   ├── pages/                   # Activity, Holdings, Performance, Simulate
│   └── lib/                     # CSV parsing, assets & FX, portfolio, performance, simulator, API, appearance settings
├── test/               # tests of the calculations (npm test)
├── insight.js          # Yahoo company data for the Insight mode
├── server.js           # Express server: API + Vite (dev) or dist/ (prod)
├── data/               # portfolios, notes, tags, price cache — gitignored
│   ├── portfolios.json
│   ├── portfolios/<id>/transactions.json
│   ├── cash_wallet.json
│   ├── note.json
│   ├── watchlist.json
│   ├── tag.json
│   ├── pack_custom.json
│   ├── targets.json
│   ├── backups/                 # safety copies written before a restore
│   ├── fund-list.json
│   └── history_cache/<SYM>.json
├── csv/                # your CSV exports (gitignored)
└── package.json
```

## API

The Express server ([server.js](server.js)) exposes:

| Endpoint | Description |
|---|---|
| `GET /api/quotes?symbols=VOO,BTC-USD,FUND:K-USA-A(A)` | Live quotes: Yahoo Finance (library first, public chart endpoint as fallback when rate-limited) and Finnomena for `FUND:` symbols. Also serves the `THB=X` exchange rate. Each quote carries its `currency` and `quoteType`, and is reused for a minute unless `after` (ms) is later than it. |
| `GET /api/history?symbol=VOO&from=2023-07-24` | Daily dividend/split-adjusted closes (Thai funds: NAV), `raw` closes not adjusted for dividends, dividend events + `currency` since `from`, cached in `data/history_cache/` for 12 hours. |
| `GET /api/insight?symbol=AAPL` | Company data of a stock or ETF ([insight.js](insight.js)): profile, ratios, statements, analysts, earnings, ETF holdings and news. Saved in `data/insight_cache/`; `fresh=1` asks Yahoo again, `partial: true` means a source failed and nothing was saved for it. |
| `GET /api/intraday?symbol=AAPL&range=1d` | Prices within the day for `1d`, `5d`, `1m` or `3m`, reused for 1 to 30 minutes. |
| `GET` / `POST /api/portfolios` | List / create portfolios (`{ name, baseCurrency }`). |
| `PATCH` / `DELETE /api/portfolios/:id` | Rename or change display currency / delete a portfolio and its files (the last one can't be deleted). |
| `GET` / `POST /api/portfolios/:id/transactions` | Load / save a portfolio's transactions. Snapshot fields (`curValue`, `pl`) are stripped on save. |
| `GET` / `POST /api/wallet` | Load / save the cash wallet (`{ balances: { THB, USD, EUR… }, shares: { <portfolio id>: { THB: %, USD: % } } }`; over 100% of any currency is refused). |
| `GET` / `POST /api/portfolios/:id/cash` | Legacy per-portfolio cash (`{ USD, THB }`), only read once to build the wallet. |
| `GET` / `POST /api/notes` | Load / save per-ticker notes (`data/note.json`, `{ TICKER: "note" }`). |
| `GET` / `POST /api/watchlist` | Load / save watched tickers (`data/watchlist.json`, `[{ ticker, type }]`). |
| `GET` / `POST /api/price-targets` | Load / save buy and sell prices (`data/price_targets.json`, `{ <quote symbol>: { buy, sell } }`). |
| `GET` / `POST /api/tags` | Load / save per-ticker tags (`data/tag.json`, `{ TICKER: "tag1, tag2" }`). |
| `GET` / `POST /api/packs` | Load / change looks of vending machine packs (`data/pack_custom.json`, `{ TICKER: { can, label, ink, text, pattern, shape } }`; only the tickers sent change, `null` removes one). |
| `GET` / `POST /api/targets` | Load all allocation targets / save one set (`{ pid, kind: "ticker" \| "type" \| "tag", targets: { name: % } }`). |
| `GET /api/backup` | Everything entered, as one backup object (portfolios, transactions, wallet, notes, tags, watchlist, targets). |
| `POST /api/restore` | Replace all data with a backup object (ids validated; a copy of the current data goes to `data/backups/` first). |

## How the numbers are calculated

- **Currency**: every figure is in the portfolio's display currency. A trade's amounts are converted
  at its own FX rate if given, otherwise at the `THB=X` close of the trade date. Live prices and
  cash are converted at today's rate. On the Performance tab each day's holding values and the
  QQQ/VOO benchmarks use that day's rate, so THB returns include the currency move.

- **Invested (cost basis)** per ticker uses the **average cost** method: buys add their Invested; a
  sell removes its share of the basis (`basis × units sold ÷ units held`), so the average cost per
  unit is unchanged by a sale. A split multiplies the units and keeps the basis
- **Realized P/L** per sale = sell proceeds (Invested of the sell row, i.e. after fee) − the average
  cost of the units sold, converted at the trade's FX rate. Total P/L = unrealized + realized
- **Net invested** (summary card & chart line) = Σ Buy **Total paid** − Σ Sell **Net
  proceeds** (Total received − fee), so both sides count the fee: Current value − Net invested is
  the profit after every fee (Total P/L leaves out buy fees, which aren't in the cost basis). Split rows move no money and are excluded. A sell row without Net
  proceeds falls back to Total received − fee, then `price × shares` − fee.
- **Current value** = live price × shares held
- **Unrealized P/L** = current value − invested (open positions only; realized gains
  from past sells are not included)
- **TWR** = daily-linked growth factors `V_t / (V_{t-1} + flow_t)` over every trading
  day since the first purchase; yearly figures link only that year's days
- **MWR** = XIRR over dated cash flows (buys negative, sell net proceeds positive, today's
  portfolio value terminal), solved by bisection
- **Benchmarks** mirror every cash flow into QQQ/VOO at that day's adjusted close —
  all sells included — so the QQQ/VOO comparison stays a fair like-for-like
- **Risk**: max drawdown = worst peak-to-bottom drop of the deposit-neutral TWR index;
  volatility = stdev of daily returns × √252
- **Dividends** = shares held on each ex-dividend date × dividend per share (from Yahoo
  history); shown separately because the return figures already include dividends via
  adjusted prices
- **What moved the portfolio** uses closes *not* adjusted for dividends and adds the dividends, so over the whole history
  it equals value − net invested + dividends. Contribution = P/L ÷ the portfolio's average value in the range
- **Rebalance, buy only**: the purchases that minimise the squared distance to the targets for the money available
- **Simulator** settles buys and sells through cash, so the portfolio total
  only shrinks by the fee (or grows by any shortfall you'd have to add). Target-weight
  mode solves the required buy by bisection.

**Approximations:** a sell row with no Total received or Net proceeds uses `price × shares` − fee. Yahoo's history is
retroactively split-adjusted, so the Performance tab counts units on today's post-split basis
(each trade's units × every later split ratio). Weekend trades roll to the next trading session, and the
Performance timeline follows US market days (crypto weekend moves show up on the next session).
Thai fund NAVs are not adjusted for fund dividend payouts, so dividend-paying funds' returns are
understated on the Performance tab.

## Theme & motion

The default theme is modeled on Apple's dark appearance (system backgrounds, separators,
systemBlue accent, green/red P&L). Each theme is a `[data-theme="…"]` block of color tokens at the top of
[src/styles.css](src/styles.css) plus an entry in `THEMES` (with its text, profit / loss and tag colors) in [src/lib/themes.js](src/lib/themes.js); chart/pie colors are in
[src/lib/portfolio.js](src/lib/portfolio.js). Animations use
[anime.js v4](https://animejs.com) through `useAnime()` in
[src/hooks/anime.js](src/hooks/anime.js), which wraps `createScope` so every animation
is cleaned up when a component re-renders or unmounts.

Extras that go on top of a theme are in `SPECIALS` in the same file. Jihanki offers [VendingMachine.jsx](src/components/VendingMachine.jsx) in place of the table on the Holdings page; what is on its
shelves is worked out in [src/lib/vending.js](src/lib/vending.js). Poker offers [PokerTable.jsx](src/components/PokerTable.jsx);
which holding is which card is in [src/lib/poker.js](src/lib/poker.js), and the card styles are `CARD_STYLES` in
[src/lib/cardArt.js](src/lib/cardArt.js). Its chip tray is [ChipTray.jsx](src/components/ChipTray.jsx), counted in
[src/lib/chipTray.js](src/lib/chipTray.js) and drawn in the rows of [Donut.jsx](src/components/Donut.jsx).

## Privacy

Your trade data never leaves your machine: the CSV is parsed in the browser, saved
only to the local `data/` folder (gitignored along with `csv/`), and the only outbound
requests are ticker symbols sent to Yahoo Finance and Thai fund codes sent to Finnomena for prices.
