// Thin wrappers over the local Express API. Every call fails soft (server not running → defaults).
import { nextTxId } from "./parse.js";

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

export async function fetchQuotes(tickers) {
  if (!tickers.length) return { quotes: {}, at: null };
  try {
    const res = await fetch("/api/quotes?symbols=" + encodeURIComponent(tickers.join(",")));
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

export async function loadSavedTransactions() {
  const data = await getJSON("/api/transactions", null);
  if (!data || !Array.isArray(data.transactions) || !data.transactions.length) return null;
  return {
    fileName: data.fileName || "saved portfolio",
    txs: data.transactions.map(t => ({ id: t.id || nextTxId(), ...t, date: new Date(t.date) })),
  };
}

export async function saveTransactions(txs, fileName) {
  try {
    await postJSON("/api/transactions", {
      fileName,
      savedAt: new Date().toISOString(),
      // curValue/pl are point-in-time snapshot values — recomputed live, not persisted
      transactions: txs.map(({ curValue, pl, ...rest }) => rest),
    });
  } catch { /* server not running — skip */ }
}

export const loadCash = () => getJSON("/api/cash", { USD: 0, THB: 0 });
export const saveCash = c => postJSON("/api/cash", c);
export const loadNotes = () => getJSON("/api/notes", {});
export const saveNotes = n => postJSON("/api/notes", n);
export const loadTags = () => getJSON("/api/tags", {});
export const saveTags = t => postJSON("/api/tags", t).catch(() => {});
