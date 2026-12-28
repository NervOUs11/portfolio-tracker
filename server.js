import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YahooFinance from "yahoo-finance2";
import { createInsight, getIntraday, getRates, isIntraday } from "./insight.js";
import { mergePacks } from "./src/lib/vending.js";

const yahooFinance = new YahooFinance({ suppressNotices: ["yahooSurvey"] });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
// Where everything is stored; DATA_DIR=… points it at another folder (e.g. to try things on test data)
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, "data");

// 5 MB for normal saves; /api/restore parses its own (larger) body
const jsonBody = express.json({ limit: "5mb" });
app.use((req, res, next) => (req.path === "/api/restore" ? next() : jsonBody(req, res, next)));
const DEV = process.argv.includes("--dev");

const readJSON = (file, fallback) => {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
};
const writeJSON = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
};
const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" };

// ---- Live quotes from Yahoo Finance ----
async function quotesViaLibrary(symbols) {
  const results = await yahooFinance.quote(symbols);
  const arr = Array.isArray(results) ? results : [results];
  const out = {};
  for (const q of arr) {
    out[q.symbol] = {
      price: q.regularMarketPrice ?? null,
      changePercent: q.regularMarketChangePercent ?? null,
      currency: q.currency ?? "USD",
      quoteType: q.quoteType ?? null,
      marketState: q.marketState ?? null,
    };
  }
  return out;
}

// Fallback: Yahoo's public chart endpoint — no cookie/crumb handshake,
// which the quote API sometimes blocks with 429.
async function quotesViaChart(symbols) {
  const out = {};
  await Promise.all(symbols.map(async (sym) => {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=1d`;
      const res = await fetch(url, { headers: UA });
      if (!res.ok) return;
      const meta = (await res.json())?.chart?.result?.[0]?.meta;
      if (!meta || meta.regularMarketPrice == null) return;
      const prev = meta.chartPreviousClose ?? meta.previousClose;
      out[meta.symbol || sym] = {
        price: meta.regularMarketPrice,
        changePercent: prev ? (meta.regularMarketPrice - prev) / prev * 100 : null,
        currency: meta.currency ?? "USD",
        quoteType: meta.instrumentType ?? null,
        marketState: null,
      };
    } catch { /* skip symbol */ }
  }));
  return out;
}

// ---- Thai mutual funds (NAV from Finnomena's public fund API) ----
// Fund symbols travel as "FUND:<code>", e.g. FUND:K-USA-A(A). NAVs are in THB.
const FUND_PREFIX = "FUND:";
const FUND_API = "https://www.finnomena.com/fn3/api/fund";
const FUND_LIST_FILE = path.join(DATA_DIR, "fund-list.json");
let fundIndex = null; // { fetchedAt, map: { CODE: fund_id }, funds: [{ code, name }] }

async function loadFundIndex() {
  const fresh = idx => idx?.funds && Date.now() - idx.fetchedAt < 24 * 3600e3;
  if (!fresh(fundIndex)) fundIndex = readJSON(FUND_LIST_FILE, null);
  if (!fresh(fundIndex)) {
    const r = await fetch(`${FUND_API}/public/list`, { headers: UA });
    if (!r.ok) throw new Error("fund list HTTP " + r.status);
    const list = await r.json();
    const map = {}, funds = [];
    for (const f of list) if (f.short_code && f.id) {
      map[f.short_code.toUpperCase()] = f.id;
      funds.push({ code: f.short_code, name: f.name_th || "" });
    }
    fundIndex = { fetchedAt: Date.now(), map, funds };
    writeJSON(FUND_LIST_FILE, fundIndex);
  }
  return fundIndex;
}

async function fundIdFor(code) {
  return (await loadFundIndex()).map[code.toUpperCase()] || null;
}

async function fundQuotes(symbols) {
  const out = {};
  await Promise.all(symbols.map(async (sym) => {
    try {
      const id = await fundIdFor(sym.slice(FUND_PREFIX.length));
      if (!id) return;
      const r = await fetch(`${FUND_API}/v2/public/funds/${id}/latest`, { headers: UA });
      if (!r.ok) return;
      const d = (await r.json())?.data;
      if (d?.value == null) return;
      out[sym] = {
        price: d.value, changePercent: d.d_change ?? null, currency: "THB",
        quoteType: "THAIFUND", marketState: null, navDate: d.date?.slice(0, 10) ?? null,
      };
    } catch { /* skip fund */ }
  }));
  return out;
}

async function fundHistory(code, fromISO) {
  const id = await fundIdFor(code);
  if (!id) throw new Error("unknown Thai fund code");
  const r = await fetch(`${FUND_API}/v2/public/funds/${id}/nav/q?range=MAX`, { headers: UA });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const navs = (await r.json())?.data?.navs || [];
  return navs
    .map(n => ({ date: String(n.date).slice(0, 10), close: n.value }))
    .filter(x => x.close != null && x.date >= fromISO);
}

// ---- Crypto (Binance first, Bitkub as fallback) ----
// Coins travel as "<COIN>-USD" (BTC-USD). Binance prices them against USDT (≈ USD); a coin Binance
// doesn't list (KUB, SIX…) is priced in THB from Bitkub. Yahoo is only the last resort.
const CRYPTO_RE = /^([A-Z0-9]{1,15})-(USD|USDT|THB)$/;
const BINANCE = "https://api.binance.com/api/v3";
const BITKUB = "https://api.bitkub.com";
const COIN_LIST_FILE = path.join(DATA_DIR, "crypto-list.json");
let coinIndex = null; // { fetchedAt, coins: [{ code, name, binance, bitkub }] }

const getJSONOk = async url => {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
};

async function loadCoinIndex() {
  const fresh = idx => idx?.coins && Date.now() - idx.fetchedAt < 24 * 3600e3;
  if (!fresh(coinIndex)) coinIndex = readJSON(COIN_LIST_FILE, null);
  if (fresh(coinIndex)) return coinIndex;
  const [bn, bk] = await Promise.allSettled([
    getJSONOk(`${BINANCE}/exchangeInfo?permissions=SPOT&symbolStatus=TRADING`),
    getJSONOk(`${BITKUB}/api/v3/market/symbols`),
  ]);
  const coins = {};
  const add = (code, patch) => { coins[code] = { code, name: "", binance: false, bitkub: false, ...coins[code], ...patch }; };
  for (const s of bn.value?.symbols || []) if (s.quoteAsset === "USDT") add(s.baseAsset, { binance: true });
  for (const s of bk.value?.result || []) if (s.quote_asset === "THB" && s.base_asset) {
    const name = String(s.description || "").replace(/^Thai Baht to\s*/i, "");
    add(s.base_asset.toUpperCase(), { bitkub: true, name });
  }
  if (!Object.keys(coins).length) {
    if (coinIndex?.coins) return coinIndex; // stale beats nothing
    throw new Error("coin lists unavailable");
  }
  coinIndex = { fetchedAt: Date.now(), coins: Object.values(coins) };
  writeJSON(COIN_LIST_FILE, coinIndex);
  return coinIndex;
}

async function binanceQuote(coin) {
  const d = await getJSONOk(`${BINANCE}/ticker/24hr?symbol=${coin}USDT`);
  if (d?.lastPrice == null) throw new Error("no price");
  return { price: +d.lastPrice, changePercent: +d.priceChangePercent, currency: "USD", source: "Binance" };
}

async function bitkubQuote(coin) {
  const d = (await getJSONOk(`${BITKUB}/api/v3/market/ticker?sym=${coin}_THB`))?.[0];
  if (d?.last == null) throw new Error("no price");
  return { price: +d.last, changePercent: d.percent_change != null ? +d.percent_change : null, currency: "THB", source: "Bitkub" };
}

async function cryptoQuotes(symbols) {
  const out = {};
  await Promise.all(symbols.map(async (sym) => {
    const [, coin, quote] = sym.match(CRYPTO_RE);
    const order = quote === "THB" ? [bitkubQuote, binanceQuote] : [binanceQuote, bitkubQuote];
    for (const fn of order) {
      try {
        out[sym] = { ...(await fn(coin)), quoteType: "CRYPTOCURRENCY", marketState: null };
        return;
      } catch { /* try the next exchange */ }
    }
  }));
  return out;
}

async function binanceHistory(coin, fromSec) {
  const series = [];
  let start = fromSec * 1000;
  for (let page = 0; page < 20; page++) {
    const rows = await getJSONOk(`${BINANCE}/klines?symbol=${coin}USDT&interval=1d&limit=1000&startTime=${start}`);
    for (const k of rows) series.push({ date: new Date(k[0]).toISOString().slice(0, 10), close: +k[4] });
    if (rows.length < 1000) break;
    start = rows[rows.length - 1][0] + 86400e3;
  }
  if (!series.length) throw new Error("no data");
  return { series, currency: "USD", source: "Binance" };
}

async function bitkubHistory(coin, fromSec) {
  const now = Math.floor(Date.now() / 1000);
  const d = await getJSONOk(`${BITKUB}/tradingview/history?symbol=${coin}_THB&resolution=1D&from=${fromSec}&to=${now}`);
  if (d?.s !== "ok" || !d.t?.length) throw new Error("no data");
  const series = d.t.map((t, i) => ({ date: new Date(t * 1000).toISOString().slice(0, 10), close: d.c[i] }))
    .filter(x => x.close != null);
  return { series, currency: "THB", source: "Bitkub" };
}

async function cryptoHistory(symbol, fromSec) {
  const [, coin, quote] = symbol.match(CRYPTO_RE);
  const order = quote === "THB" ? [bitkubHistory, binanceHistory] : [binanceHistory, bitkubHistory];
  let err;
  for (const fn of order) {
    try { return await fn(coin, fromSec); } catch (e) { err = e; }
  }
  throw err;
}

// ---- Symbol search for the transaction form's ticker dropdown ----
// GET /api/search?q=app&type=stock|etf|listed|crypto|fund → { results: [{ symbol, name, exchange }] }
// Thai funds: matched locally against Finnomena's fund list (code first, then Thai name).
// Everything else: Yahoo's search, filtered to the asset type.
const YAHOO_TYPES = { stock: ["EQUITY"], etf: ["ETF"], listed: ["EQUITY", "ETF"], crypto: ["CRYPTOCURRENCY"] };

app.get("/api/search", async (req, res) => {
  const q = String(req.query.q || "").trim().slice(0, 40);
  const type = String(req.query.type || "stock");
  if (!q) return res.json({ results: [] });
  try {
    if (type === "fund") {
      const { funds } = await loadFundIndex();
      const Q = q.toUpperCase();
      const rank = f => {
        const c = f.code.toUpperCase();
        if (c === Q) return 0;
        if (c.startsWith(Q)) return 1;
        if (c.includes(Q)) return 2;
        if (f.name.toUpperCase().includes(Q)) return 3;
        return -1;
      };
      const results = funds.map(f => [rank(f), f]).filter(([r]) => r >= 0)
        .sort((a, b) => a[0] - b[0] || a[1].code.length - b[1].code.length)
        .slice(0, 12).map(([, f]) => ({ symbol: f.code, name: f.name, exchange: "Thai fund" }));
      return res.json({ results });
    }
    if (type === "crypto") {
      try {
        const { coins } = await loadCoinIndex();
        const Q = q.toUpperCase();
        const rank = c => {
          if (c.code === Q) return 0;
          if (c.code.startsWith(Q)) return 1;
          if (c.name.toUpperCase().startsWith(Q)) return 2;
          if (c.code.includes(Q) || c.name.toUpperCase().includes(Q)) return 3;
          return -1;
        };
        const results = coins.map(c => [rank(c), c]).filter(([r]) => r >= 0)
          .sort((a, b) => a[0] - b[0] || b[1].binance - a[1].binance || a[1].code.length - b[1].code.length)
          .slice(0, 12).map(([, c]) => ({
            symbol: c.code, name: c.name,
            exchange: [c.binance && "Binance", c.bitkub && "Bitkub"].filter(Boolean).join(" · "),
          }));
        return res.json({ results });
      } catch { /* exchanges unreachable: fall back to Yahoo's search */ }
    }
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}`
      + "&quotesCount=15&newsCount=0&listsCount=0";
    const r = await fetch(url, { headers: UA });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const allowed = YAHOO_TYPES[type] || YAHOO_TYPES.stock;
    const results = ((await r.json())?.quotes || [])
      .filter(x => x.symbol && allowed.includes(x.quoteType))
      .slice(0, 10)
      .map(x => ({ symbol: x.symbol, name: x.shortname || x.longname || "", exchange: x.exchDisp || "" }));
    res.json({ results });
  } catch (e) {
    res.status(502).json({ error: "search failed: " + e.message, results: [] });
  }
});

// GET /api/quotes?symbols=VOO,BTC-USD,FUND:K-USA-A(A)
// Each quote is reused for a minute. `after` (ms): only quotes fetched since then ("Refresh prices").
const QUOTE_AGE = 60e3;
const quoteCache = new Map(); // symbol → { quote, at }
app.get("/api/quotes", async (req, res) => {
  const symbols = (req.query.symbols || "")
    .split(",").map(s => s.trim().toUpperCase()).filter(Boolean);
  if (!symbols.length) return res.status(400).json({ error: "symbols query param required" });
  const now = Date.now(), oldest = Math.max(now - QUOTE_AGE, Math.min(+req.query.after || 0, now));
  const cached = symbols.filter(s => quoteCache.get(s)?.at >= oldest);
  const wanted = symbols.filter(s => !cached.includes(s));
  const funds = wanted.filter(s => s.startsWith(FUND_PREFIX));
  const crypto = wanted.filter(s => CRYPTO_RE.test(s));
  const quotes = crypto.length ? await cryptoQuotes(crypto) : {};
  // Coins neither exchange lists still get a chance on Yahoo
  const yahoo = wanted.filter(s => !s.startsWith(FUND_PREFIX) && !quotes[s]);
  if (yahoo.length) {
    try { Object.assign(quotes, await quotesViaLibrary(yahoo)); } catch { /* fall through to chart */ }
    const missing = yahoo.filter(s => !quotes[s]);
    if (missing.length) Object.assign(quotes, await quotesViaChart(missing));
  }
  if (funds.length) Object.assign(quotes, await fundQuotes(funds));
  for (const [s, quote] of Object.entries(quotes)) quoteCache.set(s, { quote, at: now });
  let at = now;
  for (const s of cached) {
    quotes[s] = quoteCache.get(s).quote;
    at = Math.min(at, quoteCache.get(s).at);
  }
  if (!Object.keys(quotes).length)
    return res.status(502).json({ error: "Price request failed for all symbols" });
  res.json({ quotes, fetchedAt: new Date(at).toISOString() });
});

// ---- Historical daily closes (for the Performance tab and FX conversion) ----
// GET /api/history?symbol=VOO&from=2023-07-24 → { series: [{date, close}, …], dividends, splits, currency }
// Yahoo: dividend/split-adjusted closes, plus `raw` (split-adjusted only). Thai funds: daily NAV. Cached in data/history_cache/ for 12h
// (only a cache: safe to delete, it is refetched on demand).
const HIST_DIR = path.join(DATA_DIR, "history_cache");
// The cache used to live in data/history/ — move it over once instead of refetching everything
{
  const old = path.join(DATA_DIR, "history");
  if (fs.existsSync(old) && !fs.existsSync(HIST_DIR)) {
    try { fs.renameSync(old, HIST_DIR); } catch { /* refetched on demand */ }
  }
}

app.get("/api/history", async (req, res) => {
  const symbol = (req.query.symbol || "").trim().toUpperCase();
  const isFund = symbol.startsWith(FUND_PREFIX);
  const valid = isFund
    ? /^[A-Z0-9.&()+\-\/ ]{1,40}$/.test(symbol.slice(FUND_PREFIX.length))
    : /^[A-Z0-9.\-=^]{1,20}$/.test(symbol);
  if (!valid) return res.status(400).json({ error: "valid symbol required" });
  const fromISO = new Date(req.query.from || "2020-01-01").toISOString().slice(0, 10);
  const fromSec = Math.floor(new Date(fromISO).getTime() / 1000);
  const file = path.join(HIST_DIR, symbol.replace(/[^A-Z0-9.\-=]/g, "_") + ".json");

  const cached = readJSON(file, null);
  if (cached?.v === 6 && cached.fromSec <= fromSec && Date.now() - cached.fetchedAt < 12 * 3600e3)
    return res.json(cached);

  try {
    let series, dividends = [], splits = [], currency, crypto = null;
    if (CRYPTO_RE.test(symbol)) {
      try { crypto = await cryptoHistory(symbol, fromSec); } catch { /* Yahoo below */ }
    }
    if (crypto) {
      ({ series, currency } = crypto);
    } else if (isFund) {
      series = await fundHistory(symbol.slice(FUND_PREFIX.length), fromISO);
      currency = "THB";
    } else {
      const now = Math.floor(Date.now() / 1000);
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`
        + `?period1=${fromSec}&period2=${now}&interval=1d&events=div%7Csplit`;
      const r = await fetch(url, { headers: UA });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const result = (await r.json())?.chart?.result?.[0];
      const ts = result?.timestamp || [];
      const close = result?.indicators?.quote?.[0]?.close || [];
      const adj = result?.indicators?.adjclose?.[0]?.adjclose;
      series = ts
        .map((t, i) => ({ date: new Date(t * 1000).toISOString().slice(0, 10), close: adj?.[i] ?? close[i], raw: close[i] ?? adj?.[i] }))
        .filter(x => x.close != null);
      dividends = Object.values(result?.events?.dividends || {})
        .map(d => ({ date: new Date(d.date * 1000).toISOString().slice(0, 10), amount: d.amount }))
        .sort((a, b) => (a.date < b.date ? -1 : 1));
      // Splits: { date, numerator, denominator } — 4:1 → numerator 4, denominator 1
      splits = Object.values(result?.events?.splits || {})
        .map(x => ({ date: new Date(x.date * 1000).toISOString().slice(0, 10), numerator: x.numerator, denominator: x.denominator }))
        .filter(x => x.numerator > 0 && x.denominator > 0)
        .sort((a, b) => (a.date < b.date ? -1 : 1));
      currency = result?.meta?.currency || "USD";
    }
    if (!series.length) throw new Error("no data");
    const payload = { v: 6, symbol, fromSec, fetchedAt: Date.now(), currency, series, dividends, splits };
    writeJSON(file, payload);
    res.json(payload);
  } catch (e) {
    res.status(502).json({ error: `history fetch failed for ${symbol}: ` + e.message });
  }
});

// ---- Company data for the Insight mode (stocks and ETFs) ----
// GET /api/insight?symbol=AAPL → profile, ratios, statements, analysts, earnings, ETF holdings, news (see insight.js).
// Yahoo's answers are saved in data/insight_cache/ (only a cache: safe to delete); fresh=1 asks again.
const INSIGHT_DIR = path.join(DATA_DIR, "insight_cache");
const SYMBOL_RE = /^[A-Z0-9.\-=^]{1,20}$/;
const insightFile = symbol => path.join(INSIGHT_DIR, symbol.replace(/[^A-Z0-9.\-=]/g, "_") + ".json");
const getInsight = createInsight({
  read: symbol => readJSON(insightFile(symbol), null),
  write: (symbol, entry) => writeJSON(insightFile(symbol), entry),
});

app.get("/api/insight", async (req, res) => {
  const symbol = String(req.query.symbol || "").trim().toUpperCase();
  if (!SYMBOL_RE.test(symbol)) return res.status(400).json({ error: "valid symbol required" });
  try {
    const data = await getInsight(symbol, { fresh: req.query.fresh === "1" });
    if (!data) return res.status(404).json({ error: `${symbol} was not found on Yahoo Finance` });
    res.json({ ...data, rates: data.capital && !data.fund ? await getRates(data) : null });
  } catch (e) {
    res.status(502).json({ error: "Yahoo Finance could not be reached: " + e.message });
  }
});

// GET /api/intraday?symbol=AAPL&range=1d|5d|1m|3m → prices every 2, 15, 30 or 60 minutes (see getIntraday)
app.get("/api/intraday", async (req, res) => {
  const symbol = String(req.query.symbol || "").trim().toUpperCase(), range = String(req.query.range || "");
  if (!SYMBOL_RE.test(symbol) || !isIntraday(range)) return res.status(400).json({ error: "valid symbol and range required" });
  try { res.json(await getIntraday(symbol, range)); }
  catch (e) { res.status(502).json({ error: `prices failed for ${symbol}: ` + e.message }); }
});

// ---- Portfolios ----
// data/portfolios.json → { portfolios: [{ id, name, baseCurrency, createdAt }] }
// data/portfolios/<id>/transactions.json + cash.json
const PF_FILE = path.join(DATA_DIR, "portfolios.json");
const PF_DIR = path.join(DATA_DIR, "portfolios");
const CURRENCIES = ["USD", "THB"];

function loadPortfolios() {
  const idx = readJSON(PF_FILE, null);
  if (idx && Array.isArray(idx.portfolios)) return idx;
  // First run on the multi-portfolio layout: the old single portfolio becomes "Main".
  // The legacy files are copied, not moved, so nothing is lost.
  const main = { id: "main", name: "Main", baseCurrency: "USD", createdAt: new Date().toISOString() };
  const dir = path.join(PF_DIR, main.id);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ["transactions.json", "cash.json"]) {
    const legacy = path.join(DATA_DIR, f);
    if (fs.existsSync(legacy)) fs.copyFileSync(legacy, path.join(dir, f));
  }
  const fresh = { portfolios: [main] };
  writeJSON(PF_FILE, fresh);
  return fresh;
}

const cleanName = n => String(n || "").trim().slice(0, 60);

app.get("/api/portfolios", (req, res) => res.json(loadPortfolios()));

app.post("/api/portfolios", (req, res) => {
  const name = cleanName(req.body?.name);
  if (!name) return res.status(400).json({ error: "name required" });
  const baseCurrency = CURRENCIES.includes(req.body?.baseCurrency) ? req.body.baseCurrency : "USD";
  const idx = loadPortfolios();
  const p = { id: "p" + Date.now().toString(36), name, baseCurrency, createdAt: new Date().toISOString() };
  idx.portfolios.push(p);
  writeJSON(PF_FILE, idx);
  fs.mkdirSync(path.join(PF_DIR, p.id), { recursive: true });
  res.json(p);
});

// Every /api/portfolios/:id route requires an id that exists in the index
app.param("id", (req, res, next, id) => {
  const p = loadPortfolios().portfolios.find(x => x.id === id);
  if (!p) return res.status(404).json({ error: "portfolio not found" });
  req.portfolio = p;
  req.pfDir = path.join(PF_DIR, p.id);
  next();
});

app.patch("/api/portfolios/:id", (req, res) => {
  const idx = loadPortfolios();
  const p = idx.portfolios.find(x => x.id === req.portfolio.id);
  if (req.body?.name != null) { const n = cleanName(req.body.name); if (n) p.name = n; }
  if (CURRENCIES.includes(req.body?.baseCurrency)) p.baseCurrency = req.body.baseCurrency;
  writeJSON(PF_FILE, idx);
  res.json(p);
});

app.delete("/api/portfolios/:id", (req, res) => {
  const idx = loadPortfolios();
  if (idx.portfolios.length <= 1) return res.status(400).json({ error: "can't delete the last portfolio" });
  idx.portfolios = idx.portfolios.filter(x => x.id !== req.portfolio.id);
  writeJSON(PF_FILE, idx);
  fs.rmSync(req.pfDir, { recursive: true, force: true });
  res.json({ ok: true });
});

app.get("/api/portfolios/:id/transactions", (req, res) =>
  res.json(readJSON(path.join(req.pfDir, "transactions.json"), null)));

app.post("/api/portfolios/:id/transactions", (req, res) => {
  writeJSON(path.join(req.pfDir, "transactions.json"), req.body);
  res.json({ ok: true });
});

app.get("/api/portfolios/:id/cash", (req, res) =>
  res.json(readJSON(path.join(req.pfDir, "cash.json"), { USD: 0, THB: 0 })));

app.post("/api/portfolios/:id/cash", (req, res) => {
  const { USD = 0, THB = 0 } = req.body || {};
  writeJSON(path.join(req.pfDir, "cash.json"), { USD: +USD || 0, THB: +THB || 0 });
  res.json({ ok: true });
});

// ---- Cash wallet: data/cash_wallet.json ----
// { balances: { THB: 120000, USD: 3000, EUR: 50, … }, shares: { <portfolio id>: { THB: 40, USD: 100 }, … } }
// All cash lives here, in any currency, as plain balances (no history). Each portfolio gets its own
// share (%) of each currency; what isn't given to a portfolio is unallocated.
const WALLET_FILE = path.join(DATA_DIR, "cash_wallet.json");
const CCY_RE = /^[A-Z]{3}$/;

function cleanWallet(w) {
  const balances = {}, shares = {};
  for (const [c, v] of Object.entries(w?.balances || {})) if (CCY_RE.test(c) && isFinite(+v)) balances[c] = +v;
  const ids = new Set(loadPortfolios().portfolios.map(p => p.id));
  for (const [id, v] of Object.entries(w?.shares || {})) {
    if (!ids.has(id)) continue;
    const mine = {};
    for (const c of Object.keys(balances)) {
      const pct = v && typeof v === "object" ? +v[c] : +v; // older files: one % for every currency
      if (pct > 0) mine[c] = Math.min(100, pct);
    }
    if (Object.keys(mine).length) shares[id] = mine;
  }
  return { balances, shares };
}

// First run: the portfolios' old cash.json balances are added up into the wallet, and each portfolio
// gets the share of each currency it had. The old files are kept.
function loadWallet() {
  const w = readJSON(WALLET_FILE, null);
  if (w) return cleanWallet(w);
  const pfs = loadPortfolios().portfolios;
  const balances = {}, own = {};
  for (const p of pfs) {
    const c = own[p.id] = readJSON(path.join(PF_DIR, p.id, "cash.json"), {});
    for (const ccy of ["USD", "THB"]) if (+c[ccy]) balances[ccy] = (balances[ccy] || 0) + +c[ccy];
  }
  const shares = {};
  for (const p of pfs) for (const ccy in balances) {
    // Rounded down so the shares never add up to more than 100%
    const pct = Math.floor((+own[p.id][ccy] || 0) / balances[ccy] * 10000) / 100;
    if (pct > 0) (shares[p.id] ||= {})[ccy] = pct;
  }
  const fresh = { balances, shares };
  writeJSON(WALLET_FILE, fresh);
  return fresh;
}

app.get("/api/wallet", (req, res) => res.json(loadWallet()));

app.post("/api/wallet", (req, res) => {
  const w = cleanWallet(req.body);
  for (const c of Object.keys(w.balances)) {
    const sum = Object.values(w.shares).reduce((s, v) => s + (v[c] || 0), 0);
    if (sum > 100.0001) return res.status(400).json({ error: `${c} shares add up to more than 100%` });
  }
  writeJSON(WALLET_FILE, w);
  res.json(w);
});

// ---- Per-ticker notes stored in data/note.json ({ TICKER: "note", … }) — shared by all portfolios ----
const NOTE_FILE = path.join(DATA_DIR, "note.json");

app.get("/api/notes", (req, res) => res.json(readJSON(NOTE_FILE, {})));

app.post("/api/notes", (req, res) => {
  const notes = {};
  for (const [k, v] of Object.entries(req.body || {})) {
    const t = String(k).trim().toUpperCase();
    if (t && v != null && String(v).trim()) notes[t] = String(v);
  }
  writeJSON(NOTE_FILE, notes);
  res.json({ ok: true, file: "data/note.json" });
});

// ---- Per-ticker tags stored in data/tag.json ({ TICKER: "tag1, tag2", … }) — shared by all portfolios ----
const TAG_FILE = path.join(DATA_DIR, "tag.json");

app.get("/api/tags", (req, res) => res.json(readJSON(TAG_FILE, {})));

app.post("/api/tags", (req, res) => {
  const tags = {};
  for (const [k, v] of Object.entries(req.body || {})) {
    const t = String(k).trim().toUpperCase();
    if (t && v != null && String(v).trim()) tags[t] = String(v);
  }
  writeJSON(TAG_FILE, tags);
  res.json({ ok: true, file: "data/tag.json" });
});

// ---- Looks of the vending machine's packs in data/pack_custom.json ({ TICKER: { can, label, ink, text, pattern, shape }, … }) — shared by all portfolios ----
const PACK_FILE = path.join(DATA_DIR, "pack_custom.json");
const loadPacks = () => readJSON(PACK_FILE, {});

app.get("/api/packs", (req, res) => res.json(loadPacks()));

// Only the tickers sent change; null takes a ticker's look away
app.post("/api/packs", (req, res) => {
  const all = mergePacks(loadPacks(), req.body);
  writeJSON(PACK_FILE, all);
  res.json(all);
});

// ---- Watchlist stored in data/watchlist.json ([{ ticker, type }, …]) — shared by all portfolios ----
const WATCH_FILE = path.join(DATA_DIR, "watchlist.json");
const WATCH_TYPES = new Set(["stock", "etf", "fund", "crypto"]);

app.get("/api/watchlist", (req, res) => res.json(readJSON(WATCH_FILE, [])));

app.post("/api/watchlist", (req, res) => {
  const seen = new Set();
  const list = [];
  for (const it of Array.isArray(req.body) ? req.body : []) {
    const ticker = String(it?.ticker || "").trim().toUpperCase();
    const type = WATCH_TYPES.has(it?.type) ? it.type : "stock";
    const key = type + ":" + ticker;
    if (!ticker || seen.has(key)) continue;
    seen.add(key);
    list.push({ ticker, type });
  }
  writeJSON(WATCH_FILE, list);
  res.json(list);
});

// ---- Buy / sell prices in data/price_targets.json ({ <quote symbol>: { buy, sell } }) — shared by all portfolios ----
const PRICE_TARGET_FILE = path.join(DATA_DIR, "price_targets.json");
function cleanPriceTargets(body) {
  const out = {};
  for (const [k, v] of Object.entries(body && typeof body === "object" ? body : {})) {
    const sym = String(k).trim().toUpperCase(), t = {};
    for (const side of ["buy", "sell"]) if (isFinite(+v?.[side]) && +v[side] > 0) t[side] = +v[side];
    if (sym && Object.keys(t).length) out[sym] = t;
  }
  return out;
}

app.get("/api/price-targets", (req, res) => res.json(readJSON(PRICE_TARGET_FILE, {})));

app.post("/api/price-targets", (req, res) => {
  const all = cleanPriceTargets(req.body);
  writeJSON(PRICE_TARGET_FILE, all);
  res.json(all);
});

// ---- Target allocation in data/targets.json — per portfolio (Main = "__all__"), per view ----
// { <portfolio id>: { ticker: { VOO: 40, … }, type: { ETF: 50, … }, tag: { Core: 60, … } }, … }
const TARGET_FILE = path.join(DATA_DIR, "targets.json");
const TARGET_KINDS = ["ticker", "type", "tag"];

app.get("/api/targets", (req, res) => res.json(readJSON(TARGET_FILE, {})));

app.post("/api/targets", (req, res) => {
  const pid = String(req.body?.pid || "").trim();
  const kind = req.body?.kind;
  if (!pid || !TARGET_KINDS.includes(kind)) return res.status(400).json({ error: "pid and kind required" });
  const clean = {};
  for (const [k, v] of Object.entries(req.body?.targets || {})) {
    const n = +v;
    if (String(k).trim() && isFinite(n) && n > 0) clean[String(k).trim()] = Math.round(n * 100) / 100;
  }
  const all = readJSON(TARGET_FILE, {});
  all[pid] = { ...(all[pid] || {}), [kind]: clean };
  writeJSON(TARGET_FILE, all);
  res.json(all);
});

// ---- Goals in data/goals.json — per portfolio (Main = "__all__") ----
// { <portfolio id>: [{ id, name, target, currency, date: "YYYY-MM", monthly, ret, includeCash }, …], … }
const GOAL_FILE = path.join(DATA_DIR, "goals.json");
const num = (v, d = 0) => (isFinite(+v) ? +v : d);
const cleanGoal = g => ({
  id: String(g?.id || "").slice(0, 40) || "g" + Date.now().toString(36),
  name: String(g?.name || "Goal").trim().slice(0, 80) || "Goal",
  target: Math.max(0, num(g?.target)),
  currency: CURRENCIES.includes(g?.currency) ? g.currency : "USD",
  date: /^\d{4}-\d{2}$/.test(g?.date || "") ? g.date : "",
  monthly: Math.max(0, num(g?.monthly)),
  ret: Math.max(-50, Math.min(100, num(g?.ret, 7))),
  includeCash: g?.includeCash !== false,
});

app.get("/api/goals", (req, res) => res.json(readJSON(GOAL_FILE, {})));

app.post("/api/goals", (req, res) => {
  const pid = String(req.body?.pid || "").trim();
  if (!pid || !Array.isArray(req.body?.goals)) return res.status(400).json({ error: "pid and goals required" });
  const all = readJSON(GOAL_FILE, {});
  const goals = req.body.goals.slice(0, 50).map(cleanGoal);
  if (goals.length) all[pid] = goals; else delete all[pid];
  writeJSON(GOAL_FILE, all);
  res.json(all);
});

// ---- Backup / restore: everything the user entered, in one JSON file ----
// Price caches and the fund list are left out (they're re-fetched). Restore replaces the current
// data, after saving a copy of it to data/backups/before-restore-<time>.json.
const BACKUP_VERSION = 1;
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

function collectBackup() {
  const index = loadPortfolios();
  const portfolios = {};
  for (const p of index.portfolios) {
    const dir = path.join(PF_DIR, p.id);
    portfolios[p.id] = {
      transactions: readJSON(path.join(dir, "transactions.json"), null),
      cash: readJSON(path.join(dir, "cash.json"), null),
    };
  }
  return {
    app: "portfolio-tracker", version: BACKUP_VERSION, exportedAt: new Date().toISOString(),
    index, portfolios,
    wallet: readJSON(WALLET_FILE, null), notes: readJSON(NOTE_FILE, {}), tags: readJSON(TAG_FILE, {}),
    watchlist: readJSON(WATCH_FILE, []), targets: readJSON(TARGET_FILE, {}),
    goals: readJSON(GOAL_FILE, {}), priceTargets: readJSON(PRICE_TARGET_FILE, {}),
    packs: loadPacks(),
  };
}

app.get("/api/backup", (req, res) => {
  res.setHeader("Content-Disposition", `attachment; filename="portfolio-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(collectBackup());
});

app.post("/api/restore", express.json({ limit: "50mb" }), (req, res) => {
  const b = req.body;
  if (!b || b.app !== "portfolio-tracker" || !b.index || !Array.isArray(b.index.portfolios) || !b.index.portfolios.length)
    return res.status(400).json({ error: "not a portfolio-tracker backup" });
  if (b.version > BACKUP_VERSION) return res.status(400).json({ error: "backup is from a newer version of the app" });
  const ids = b.index.portfolios.map(p => p?.id);
  if (!ids.every(id => typeof id === "string" && SAFE_ID.test(id)) || new Set(ids).size !== ids.length)
    return res.status(400).json({ error: "backup has invalid portfolio ids" });

  // Safety copy of what's there now
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  writeJSON(path.join(DATA_DIR, "backups", `before-restore-${stamp}.json`), collectBackup());

  // Replace portfolios: drop folders not in the backup, write every portfolio's files
  const keep = new Set(ids);
  if (fs.existsSync(PF_DIR)) for (const d of fs.readdirSync(PF_DIR)) {
    if (!keep.has(d)) fs.rmSync(path.join(PF_DIR, d), { recursive: true, force: true });
  }
  for (const p of b.index.portfolios) {
    const dir = path.join(PF_DIR, p.id);
    fs.mkdirSync(dir, { recursive: true });
    const data = b.portfolios?.[p.id] || {};
    const txFile = path.join(dir, "transactions.json"), cashFile = path.join(dir, "cash.json");
    if (data.transactions) writeJSON(txFile, data.transactions); else fs.rmSync(txFile, { force: true });
    if (data.cash) writeJSON(cashFile, data.cash); else fs.rmSync(cashFile, { force: true });
  }
  writeJSON(PF_FILE, {
    portfolios: b.index.portfolios.map(p => ({
      id: p.id, name: cleanName(p.name) || p.id, baseCurrency: CURRENCIES.includes(p.baseCurrency) ? p.baseCurrency : "USD",
      createdAt: p.createdAt || new Date().toISOString(),
    })),
  });
  if (b.wallet) writeJSON(WALLET_FILE, cleanWallet(b.wallet));
  writeJSON(NOTE_FILE, b.notes && typeof b.notes === "object" ? b.notes : {});
  writeJSON(TAG_FILE, b.tags && typeof b.tags === "object" ? b.tags : {});
  writeJSON(WATCH_FILE, Array.isArray(b.watchlist) ? b.watchlist : []);
  writeJSON(TARGET_FILE, b.targets && typeof b.targets === "object" ? b.targets : {});
  writeJSON(GOAL_FILE, b.goals && typeof b.goals === "object" ? b.goals : {});
  writeJSON(PRICE_TARGET_FILE, cleanPriceTargets(b.priceTargets));
  writeJSON(PACK_FILE, mergePacks({}, b.packs));
  res.json({ ok: true, portfolios: ids.length, safetyCopy: `data/backups/before-restore-${stamp}.json` });
});

// ---- Front end: Vite dev middleware (npm run dev) or the built dist/ (npm start) ----
const server = app.listen(PORT, () => {
  console.log(`Portfolio tracker running at http://localhost:${PORT}${DEV ? " (dev)" : ""}`);
});

if (DEV) {
  const { createServer } = await import("vite");
  const vite = await createServer({
    root: __dirname,
    server: { middlewareMode: true, hmr: { server } },
    appType: "spa",
  });
  app.use(vite.middlewares);
} else {
  const DIST = path.join(__dirname, "dist");
  if (!fs.existsSync(path.join(DIST, "index.html")))
    console.warn("dist/ not found — run `npm run build` (or use `npm run dev`).");
  app.use(express.static(DIST));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(DIST, "index.html")));
}
