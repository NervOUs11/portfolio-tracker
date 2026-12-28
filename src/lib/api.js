// Thin wrappers over the local Express API. Every call fails soft (server not running → defaults).
import { nextTxId } from "./parse.js";
import { convertSplitPairs } from "./splits.js";
import { normCryptoTx } from "./assets.js";

const getJSON = async (url, fallback) => {
  try {
    const res = await fetch(url);
    if (!res.ok) return fallback;
    return (await res.json()) ?? fallback;
  } catch { return fallback; }
};
const postJSON = async (url, body) => {
  const res = await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
};

// The server reuses a quote for a minute, unless "Refresh prices" was pressed since it was fetched
let quotesAfter = 0;
export const expireQuotes = () => { quotesAfter = Date.now(); };

export async function fetchQuotes(tickers) {
  if (!tickers.length) return { quotes: {}, at: null };
  try {
    const res = await fetch("/api/quotes?symbols=" + encodeURIComponent(tickers.join(",")) + (quotesAfter ? "&after=" + quotesAfter : ""));
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    return { quotes: data.quotes || {}, at: data.fetchedAt ? new Date(data.fetchedAt) : new Date() };
  } catch { return { quotes: {}, at: null }; }
}

export async function fetchUsdThb() {
  const { quotes } = await fetchQuotes(["THB=X"]);
  return quotes["THB=X"]?.price ?? null;
}

export async function fetchHistory(symbol, fromISO) {
  const res = await fetch(`/api/history?symbol=${encodeURIComponent(symbol)}&from=${fromISO}`);
  if (!res.ok) throw new Error(symbol);
  return res.json(); // { series: [{date, close}], dividends: [{date, amount}] }
}

// THB=X daily history (THB per USD) for converting past trades; [] when unavailable
export async function fetchFxHistory(fromISO) {
  try { return (await fetchHistory("THB=X", fromISO)).series || []; }
  catch { return []; }
}

const sendJSON = async (method, url, body) => {
  const res = await fetch(url, {
    method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "HTTP " + res.status);
  return res.json();
};

// ---------- Portfolios ----------
export const loadPortfolios = async () => (await getJSON("/api/portfolios", null))?.portfolios ?? null;
export const createPortfolio = (name, baseCurrency) => postJSON("/api/portfolios", { name, baseCurrency });
export const updatePortfolio = (id, patch) => sendJSON("PATCH", `/api/portfolios/${id}`, patch);
export const deletePortfolio = id => sendJSON("DELETE", `/api/portfolios/${id}`);

const pf = id => `/api/portfolios/${encodeURIComponent(id)}`;

export async function loadSavedTransactions(pid) {
  const data = await getJSON(pf(pid) + "/transactions", null);
  if (!data || !Array.isArray(data.transactions) || !data.transactions.length) return null;
  // Saved data from before ratio splits may still hold Sell + Split pairs: convert them in memory
  // (the file is rewritten in the new form on the next save)
  // Pair tickers saved before they were normalized (THB_BTC) load as the coin paid in that currency
  const { txs } = convertSplitPairs(data.transactions.map(t => {
    const { ccyDefaulted, ...n } = normCryptoTx(t);
    return { id: t.id || nextTxId(), ...n, date: new Date(t.date) };
  }));
  return { fileName: data.fileName || "saved portfolio", txs };
}

export async function saveTransactions(pid, txs, fileName) {
  try {
    await postJSON(pf(pid) + "/transactions", {
      fileName,
      savedAt: new Date().toISOString(),
      // curValue/pl are point-in-time snapshot values — recomputed live, not persisted
      transactions: txs.map(({ curValue, pl, ...rest }) => rest),
    });
  } catch { /* server not running — skip */ }
}

// Cash wallet: { balances: { THB, USD, EUR… }, shares: { <portfolio id>: { THB: %, USD: % } } }
export const loadWallet = () => getJSON("/api/wallet", { balances: {}, shares: {} });
export const saveWallet = w => postJSON("/api/wallet", w);
export const loadNotes = () => getJSON("/api/notes", {});
export const saveNotes = n => postJSON("/api/notes", n);
export const loadBackup = () => getJSON("/api/backup", null);
export const restoreBackup = backup => sendJSON("POST", "/api/restore", backup);
export const loadTargets =() => getJSON("/api/targets", {});
export const saveTargets = (pid, kind, targets) => postJSON("/api/targets", { pid, kind, targets });
export const loadGoals = () => getJSON("/api/goals", {});
export const saveGoals = (pid, goals) => postJSON("/api/goals", { pid, goals });
export const loadWatchlist =() => getJSON("/api/watchlist", []);
export const saveWatchlist = list => postJSON("/api/watchlist", list);
export const loadPriceTargets = () => getJSON("/api/price-targets", {});
export const savePriceTargets = t => postJSON("/api/price-targets", t);
export const loadPacks = () => getJSON("/api/packs", {});
export const savePacks = changes => postJSON("/api/packs", changes); // { TICKER: look or null }: the others stay
export const loadTags = () => getJSON("/api/tags", {});
export const saveTags = t => postJSON("/api/tags", t).catch(() => {});

// Ticker suggestions for the transaction form: [{ symbol, name, exchange }]
export async function searchSymbols(q, type, signal) {
  const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(type)}`, { signal });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return (await res.json()).results || [];
}

// Company data for the Insight mode; throws with the server's message. fresh: ask Yahoo again
export async function fetchInsight(symbol, { signal, fresh } = {}) {
  const res = await fetch("/api/insight?symbol=" + encodeURIComponent(symbol) + (fresh ? "&fresh=1" : ""), { signal });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
  return data;
}

// Prices within the day: { points: [{ t, close }], previousClose, timezone, session }. range: 1d | 5d | 1m | 3m
export async function fetchIntraday(symbol, range) {
  const res = await fetch(`/api/intraday?symbol=${encodeURIComponent(symbol)}&range=${range}`);
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}
