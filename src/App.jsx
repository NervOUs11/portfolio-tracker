import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import * as api from "./lib/api.js";
import { computeHoldings, computeRealized, applyLivePrices, computeSummary, fmtMoney, fmtSigned, fmtPct, plClass, loadPref, savePref } from "./lib/portfolio.js";
import { makeConverter, CURRENCIES, ccySym } from "./lib/assets.js";
import { computePerformance } from "./lib/performance.js";
import { parseCSV, detectColumns, buildTransactions } from "./lib/parse.js";
import { useAnime, fadeUp, REDUCED_MOTION } from "./hooks/anime.js";
import { playModeSwitch } from "./hooks/modeSwitch.js";
import { Card, Icon, ConfirmDialog, PromptDialog } from "./components/common.jsx";
import Sidebar, { TABS, ALL_ID } from "./components/Sidebar.jsx";
import Dropzone from "./components/Dropzone.jsx";
import ImportReview from "./components/ImportReview.jsx";
import { reviewSymbols, buildImportReview, applyImportChoices, mergeImport } from "./lib/importReview.js";
import { convertSplitPairs, checkSplitsWithYahoo, fillSplitRatios } from "./lib/splits.js";
import ActivityPage from "./pages/ActivityPage.jsx";
import { mergePacks } from "./lib/vending.js";
import HoldingsPage from "./pages/HoldingsPage.jsx";
import PerformancePage from "./pages/PerformancePage.jsx";
import RiskPage from "./pages/RiskPage.jsx";
import DividendsPage from "./pages/DividendsPage.jsx";
import WatchlistPage from "./pages/WatchlistPage.jsx";
import TickerDrawer from "./components/TickerDrawer.jsx";
import BackupDialog from "./components/BackupDialog.jsx";
import SimulatePage from "./pages/SimulatePage.jsx";
import SettingsDrawer from "./components/SettingsDrawer.jsx";
import { loadAppearance, saveChoice, applyAppearance } from "./lib/appearance.js";
import { ChartStyleContext } from "./lib/chartStyle.js";
import GoalsPage from "./pages/GoalsPage.jsx";
import { INSIGHT_VIEWS } from "./lib/insight.js";
import InsightPage from "./pages/InsightPage.jsx";
import CashPage from "./pages/CashPage.jsx";
import { CASH_ID, EXTRA_RATE_SYMBOLS, thbRates, cashValue, scaleBalances } from "./lib/wallet.js";

const FX_FROM = "2010-01-01"; // one THB=X history fetch covers every trade date (cached server-side)

// "Main" is not a stored portfolio: it is every portfolio combined. Its rows carry the portfolio
// they belong to (pid) and their id there (srcId); edits are written back to that portfolio.
const EMPTY = [];
const fromAll = ({ pid, srcId, id, ...t }) => ({ ...t, id: srcId });

export default function App() {
  // ---------- Portfolios ----------
  const [portfolios, setPortfolios] = useState([]);
  const [activeId, setActiveIdState] = useState(() => loadPref("activePortfolio", ALL_ID));
  const setActiveId = useCallback(id => { setActiveIdState(id); savePref("activePortfolio", id); }, []);
  const isAll = activeId === ALL_ID;
  const isCash = activeId === CASH_ID;                      // the cash wallet page
  const portfolio = portfolios.find(p => p.id === activeId) || null;
  const [allBase, setAllBase] = useState(() => loadPref("allBaseCurrency", "USD"));
  const base = (isAll || isCash ? allBase : portfolio?.baseCurrency) === "THB" ? "THB" : "USD";
  const pfIdsKey = portfolios.map(p => p.id).join(",");

  // ---------- Data (of the active portfolio) ----------
  const [txs, setTxs] = useState([]);
  const [fileName, setFileName] = useState("");
  const [fileNames, setFileNames] = useState({});             // Main: each portfolio's source file name
  const [manual, setManual] = useState(false);                // "start empty" chosen on the dropzone
  const [pendingImport, setPendingImport] = useState(null);   // { fileName, txs, rows, splits } awaiting the ticker review
  const [importing, setImporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);        // "Import CSV" chosen on a portfolio that has data
  const [quotes, setQuotes] = useState({});
  const [quotesAt, setQuotesAt] = useState(null);
  const [wallet, setWallet] = useState({ balances: {}, shares: {} }); // all cash: balances + each portfolio's % of each currency
  const [walletQuotes, setWalletQuotes] = useState({});       // other currencies' THB rates (EURTHB=X…)
  const [usdthb, setUsdthb] = useState(null);                 // THB per 1 USD, live
  const [fx, setFx] = useState({ loading: false, at: null, failed: false }); // state of the live USD/THB fetch
  const [fxSeries, setFxSeries] = useState([]);               // THB=X daily history
  const [notes, setNotes] = useState({});
  const [tags, setTags] = useState({});
  const [packs, setPacks] = useState({});     // looks of the vending machine's packs, per ticker
  const [packsFailed, setPacksFailed] = useState(false);
  const [targets, setTargets] = useState({}); // target allocation per portfolio id
  const [goals, setGoals] = useState({});     // goals per portfolio id
  const [backupOpen, setBackupOpen] = useState(false);
  const [detail, setDetail] = useState(null); // ticker detail drawer: { ticker, type }
  const openTicker = useCallback((ticker, type) => setDetail({ ticker, type: type || "stock" }), []);
  const [refreshKey, setRefreshKey] = useState(0);
  const [perf, setPerf] = useState(null);                     // { status, data?, error? }
  const [tab, setTabState] = useState(() => {
    const t = loadPref("activeTab", "tab-activity");
    return TABS.some(x => x.id === t) ? t : "tab-activity";
  });
  const setTab = useCallback(t => { setTabState(t); savePref("activeTab", t); }, []);

  const [look, setLook] = useState(loadAppearance); // colours, fonts, materials, chart styles… (Settings)

  // Mode (toggle at the top of the sidebar): the portfolio pages, or Insight, which looks into one stock
  const [mode, setModeState] = useState(() => (loadPref("appMode", "portfolio") === "insight" ? "insight" : "portfolio"));
  /** Changes the mode behind the scene in hooks/modeSwitch.js; `also` runs at the same moment. */
  const setMode = (m, also) => {
    const swap = () => { also?.(); setModeState(m); savePref("appMode", m); mainRef.current?.scrollTo({ top: 0 }); };
    if (m === mode) { swap(); return; }
    playModeSwitch(m, { swap, off: look.move === "none" });
  };
  const [insight, setInsight] = useState(() => { // the open stock's symbol, whether it is a fund (once loaded), and the last ones opened
    const recent = loadPref("insightRecent", []);
    return { symbol: String(loadPref("insightSymbol", "") || ""), recent: Array.isArray(recent) ? recent : [] };
  });
  const [insightView, setInsightViewState] = useState(() => { const v = loadPref("insightView", "insight"); return INSIGHT_VIEWS.some(([id]) => id === v) ? v : "insight"; });
  const setInsightView = useCallback(v => { setInsightViewState(v); savePref("insightView", v); mainRef.current?.scrollTo({ top: 0 }); }, []);
  const openInsight = (symbol, view) => setMode("insight", () => {
    if (view) setInsightView(view);
    setInsight(i => ({ ...i, symbol }));
    setDetail(null);
  });
  const insightLoaded = useCallback((symbol, fund) => { // once it has loaded, so a mistyped ticker isn't kept
    setInsight(i => ({ ...i, fund, recent: i.recent.includes(symbol) ? i.recent : [symbol, ...i.recent].slice(0, 12) }));
  }, []);
  useEffect(() => { savePref("insightSymbol", insight.symbol); savePref("insightRecent", insight.recent); }, [insight]);

  const changeLook = useCallback((k, value) => { setLook(l => ({ ...l, [k]: value })); saveChoice(k, value); }, []);
  useLayoutEffect(() => applyAppearance(look), [look]);
  const [settingsTab, setSettingsTab] = useState(null); // open Settings on this tab; null = closed
  const closeSettings = useCallback(() => setSettingsTab(null), []);

  // Live USD/THB (Yahoo THB=X): on load, on "Refresh prices" and from the rate button in the header.
  // A failed fetch keeps the last rate.
  const fetchFx = useCallback(() => {
    setFx(f => ({ ...f, loading: true }));
    api.fetchUsdThb()
      .then(rate => {
        if (rate) { setUsdthb(rate); setFx({ loading: false, at: new Date(), failed: false }); }
        else setFx(f => ({ ...f, loading: false, failed: true }));
      })
      .catch(() => setFx(f => ({ ...f, loading: false, failed: true })));
  }, []);

  // Initial load: portfolio list, FX, notes, tags
  useEffect(() => {
    api.loadPortfolios().then(list => {
      if (!list?.length) return;
      setPortfolios(list);
      setActiveIdState(cur => {
        const id = cur === ALL_ID || cur === CASH_ID || list.some(p => p.id === cur) ? cur : ALL_ID;
        savePref("activePortfolio", id);
        return id;
      });
    });
    fetchFx();
    api.fetchFxHistory(FX_FROM).then(setFxSeries);
    api.loadNotes().then(n => setNotes(n || {}));
    api.loadPacks().then(p => setPacks(p || {}));
    api.loadTags().then(t => setTags(t || {}));
    api.loadTargets().then(t => setTargets(t || {}));
    api.loadGoals().then(g => setGoals(g || {}));
    api.loadWallet().then(setWallet);
  }, []);

  // Switching portfolio: load its transactions + cash, drop everything derived from the old one
  const perfReq = useRef(null);
  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    setTxs([]); setFileName(""); setManual(false); setPendingImport(null); setImportOpen(false); setQuotes({}); setQuotesAt(null);
    setPerf(null); perfReq.current = null;
    if (activeId === ALL_ID) {
      // Main = every portfolio's transactions and cash added together
      const ids = pfIdsKey ? pfIdsKey.split(",") : [];
      if (!ids.length) return;
      Promise.all(ids.map(id => api.loadSavedTransactions(id))).then(all => {
        if (cancelled) return;
        const names = {};
        const merged = all.flatMap((saved, i) => {
          names[ids[i]] = saved?.fileName || "";
          return (saved?.txs || []).map(t => ({ ...t, pid: ids[i], srcId: t.id, id: ids[i] + "/" + t.id }));
        });
        setTxs(merged.sort((a, b) => a.date - b.date)); setFileNames(names);
      });
      return () => { cancelled = true; };
    }
    if (activeId === CASH_ID) return;
    api.loadSavedTransactions(activeId).then(saved => {
      if (!cancelled && saved) { setTxs(saved.txs); setFileName(saved.fileName); }
    });
    return () => { cancelled = true; };
  }, [activeId, activeId === ALL_ID ? pfIdsKey : ""]);

  // ---------- Derived ----------
  const cv = useMemo(() => makeConverter(base, fxSeries, usdthb), [base, fxSeries, usdthb]);
  const baseHoldings = useMemo(() => computeHoldings(txs, cv), [txs, cv]);
  const symbolsKey = baseHoldings.map(p => p.symbol).join(",");
  const holdings = useMemo(() => applyLivePrices(baseHoldings, quotes, cv), [baseHoldings, quotes, cv]);
  const summary = useMemo(() => computeSummary(txs, holdings, cv), [txs, holdings, cv]);
  const realized = useMemo(() => computeRealized(txs, cv), [txs, cv]);
  const live = Object.keys(quotes).length > 0 && quotesAt != null;
  // Cash: Main has the whole wallet, a portfolio its share of each currency
  const rates = useMemo(() => thbRates(walletQuotes, usdthb), [walletQuotes, usdthb]);
  const cashBalances = useMemo(() => (isAll ? wallet.balances : scaleBalances(wallet.balances, wallet.shares[activeId])),
    [wallet, isAll, activeId]);
  const cashShare = isAll ? null : wallet.shares[activeId] || {};
  const cashBase = cashValue(cashBalances, rates, cv);
  const hasData = !isCash && (txs.length > 0 || manual || isAll);
  const showImport = !!portfolio && (!hasData || importOpen); // dropzone / ticker review instead of the pages
  const money = useCallback(v => fmtMoney(v, base), [base]);

  // THB rates of the cash currencies (USD/THB comes from THB=X): on load and on "Refresh prices"
  useEffect(() => {
    let cancelled = false;
    api.fetchQuotes(EXTRA_RATE_SYMBOLS).then(({ quotes }) => { if (!cancelled) setWalletQuotes(q => ({ ...q, ...quotes })); });
    return () => { cancelled = true; };
  }, [refreshKey]);

  const saveWallet = async w => { const saved = await api.saveWallet(w); setWallet(saved); };

  // Live quotes whenever the set of symbols changes or "Refresh prices" is pressed
  useEffect(() => {
    if (!symbolsKey) return;
    let cancelled = false;
    api.fetchQuotes(symbolsKey.split(",")).then(({ quotes, at }) => {
      if (cancelled) return;
      setQuotes(quotes); setQuotesAt(Object.keys(quotes).length ? at : null);
    });
    return () => { cancelled = true; };
  }, [symbolsKey, refreshKey]);

  // Performance is heavy (fetches years of history) → compute lazily when its page is open.
  // The request keeps running if you leave the page; only a newer request (new data, another
  // base currency or "Refresh prices") supersedes it. A failed request is retried on the next visit.
  useEffect(() => {
    if (!["tab-performance", "tab-risk", "tab-dividends", "tab-goals"].includes(tab)) return; // risk, dividends & the goals' CAGR come from the same history
    if (!txs.length) { perfReq.current = null; setPerf({ status: "empty" }); return; }
    const cur = perfReq.current;
    if (cur && cur.txs === txs && cur.rk === refreshKey && cur.base === base && !cur.failed) return;
    const req = { txs, rk: refreshKey, base, failed: false };
    perfReq.current = req;
    setPerf({ status: "loading" });
    computePerformance(txs, base)
      .then(data => { if (perfReq.current === req) setPerf({ status: "ok", data }); })
      .catch(e => {
        req.failed = true;
        if (perfReq.current === req) setPerf({ status: "error", error: e.message });
      });
  }, [tab, txs, refreshKey, base]);


  // ---------- Actions ----------
  const updateTxs = useCallback(next => {
    const sorted = next.slice().sort((a, b) => a.date - b.date);
    if (activeId === ALL_ID) {
      // Write back only the portfolios whose rows changed (added, edited, deleted or moved)
      const group = list => {
        const g = {};
        for (const t of list) (g[t.pid] ||= []).push(t);
        return g;
      };
      const before = group(txs), after = group(sorted);
      for (const pid of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const a = before[pid] || [], b = after[pid] || [];
        if (a.length === b.length && a.every((t, i) => t === b[i])) continue;
        api.saveTransactions(pid, b.map(fromAll), fileNames[pid] || "added in app");
      }
    } else api.saveTransactions(activeId, sorted, fileName);
    setTxs(sorted);
  }, [activeId, fileName, fileNames, txs]);

  const handleFile = useCallback(file => {
    const reader = new FileReader();
    reader.onload = async e => {
      const rows = parseCSV(e.target.result);
      const det = detectColumns(rows);
      if (!det) { alert("Could not find columns for date / ticker / action in this CSV. Check the header row."); return; }
      const parsed = buildTransactions(rows, det);
      if (!parsed.length) { alert("Header found, but no valid transaction rows could be parsed."); return; }
      // Look every ticker up as each kind of asset it could be, then let the user confirm per ticker
      setImporting(true);
      // Sell + Split pairs (the sheet's way of recording a split) → one Split row with a ratio,
      // checked against Yahoo's split history
      const paired = convertSplitPairs(parsed);
      const history = (sym, from) => api.fetchHistory(sym, from);
      const checked = await checkSplitsWithYahoo(paired.txs, paired.converted, history);
      // Split rows with no ratio: the ratio of Yahoo's split on that date
      const filled = await fillSplitRatios(checked.txs, history);
      const withSplits = filled.txs;
      const checks = [...checked.checks.map(c => ({ ...c, kind: "pair" })), ...filled.checks]
        .sort((a, b) => a.date.localeCompare(b.date));
      const { quotes: q } = await api.fetchQuotes(reviewSymbols(withSplits));
      setImporting(false);
      setPendingImport({ fileName: file.name, txs: withSplits, rows: buildImportReview(withSplits, q, cv.live, txs), splits: checks });
    };
    reader.readAsText(file, "UTF-8");
  }, [activeId, cv, txs]);

  // The CSV is added to what the portfolio already has; rows already there keep the saved version
  const commitImport = (parsed, name, choices) => {
    const { txs: merged } = mergeImport(txs, applyImportChoices(parsed, choices));
    const fname = txs.length && fileName ? fileName : name;
    setPendingImport(null); setImportOpen(false);
    setTxs(merged); setFileName(fname);
    api.saveTransactions(activeId, merged, fname);
  };

  const openImport = () => { setImportOpen(true); setPendingImport(null); };
  const cancelImport = () => { setImportOpen(false); setPendingImport(null); };
  const refresh = () => { api.expireQuotes(); setRefreshKey(k => k + 1); fetchFx(); };

  const updateTags = useCallback(next => { setTags(next); api.saveTags(next); }, []);
  // Saved a moment after the last change: a color picker sends many. What could not be saved goes with the next one
  const packQueue = useRef({ changes: {}, timer: 0 });
  const updatePacks = useCallback(changes => {
    const q = packQueue.current;
    setPacks(p => mergePacks(p, changes));
    Object.assign(q.changes, changes);
    clearTimeout(q.timer);
    q.timer = setTimeout(() => {
      const sent = q.changes;
      q.changes = {};
      api.savePacks(sent).then(() => setPacksFailed(false), () => { q.changes = { ...sent, ...q.changes }; setPacksFailed(true); });
    }, 300);
  }, []);
  const saveGoals = useCallback(next => {
    setGoals(g => ({ ...g, [activeId]: next }));
    api.saveGoals(activeId, next).catch(() => {});
  }, [activeId]);

  // Which portfolio dialog is open: "create" | "rename" | "delete" | null
  const [pfDialog, setPfDialog] = useState(null);
  const createPortfolio = async name => {
    setPfDialog(null);
    try {
      const p = await api.createPortfolio(name.trim(), base);
      setPortfolios(ps => [...ps, p]);
      setActiveId(p.id);
    } catch (e) { alert("Could not create the portfolio: " + e.message); }
  };
  const renamePortfolio = async name => {
    setPfDialog(null);
    if (!portfolio || !name?.trim() || name.trim() === portfolio.name) return;
    try {
      const p = await api.updatePortfolio(portfolio.id, { name: name.trim() });
      setPortfolios(ps => ps.map(x => (x.id === p.id ? p : x)));
    } catch (e) { alert("Could not rename: " + e.message); }
  };
  const deletePortfolio = async () => {
    setPfDialog(null);
    if (!portfolio || portfolios.length < 2) return;
    try {
      await api.deletePortfolio(portfolio.id);
      const rest = portfolios.filter(x => x.id !== portfolio.id);
      setPortfolios(rest);
      setWallet(w => { const { [portfolio.id]: _, ...shares } = w.shares; return { ...w, shares }; });
      setActiveId(rest[0].id);
    } catch (e) { alert("Could not delete: " + e.message); }
  };
  const setBase = async ccy => {
    if (ccy === base) return;
    if (isAll || isCash) { setAllBase(ccy); savePref("allBaseCurrency", ccy); return; }
    if (!portfolio) return;
    setPortfolios(ps => ps.map(x => (x.id === portfolio.id ? { ...x, baseCurrency: ccy } : x)));
    api.updatePortfolio(portfolio.id, { baseCurrency: ccy }).catch(() => {});
  };

  // ---------- Animations ----------
  const mainRef = useRef(null);
  const pageRefs = useRef({});

  // Page switch: the new page fades up, then its sections cascade in
  useLayoutEffect(() => {
    if (!hasData) return;
    mainRef.current?.scrollTo({ top: 0 });
    const page = pageRefs.current[tab];
    if (!page || REDUCED_MOTION) return;
    const a1 = animate(page, { opacity: { from: 0, to: 1 }, x: { from: 18, to: 0 }, duration: 420, ease: "outCubic" });
    const sections = page.querySelectorAll(":scope > section, :scope > div > section");
    const a2 = animate(sections, fadeUp({ delay: stagger(70, { start: 60 }) }));
    return () => { a1.revert(); a2.revert(); };
  }, [tab, hasData]);

  // Summary cards spring in one after another when data first appears
  const cardsRef = useRef(null);
  useAnime(cardsRef, () => {
    animate(".card", { ...fadeUp(), scale: { from: 0.96, to: 1 }, delay: stagger(80) });
  }, [hasData]);

  const pageTitle = TABS.find(t => t.id === tab)?.label;

  return (
    <ChartStyleContext.Provider value={look.chart}>
    <div className={"app" + (hasData ? " has-data" : "")}>
      <Sidebar onBackup={() => setBackupOpen(true)} onSettings={() => setSettingsTab("theme")} look={look} tab={tab} setTab={setTab} hasData={hasData} live={live} quotesAt={quotesAt}
        onRefresh={refresh} onReset={isAll || isCash ? null : openImport} cashMode={isCash}
        mode={mode} onMode={m => { if (m !== mode) setMode(m); }}
        insight={{ ...insight, view: insightView, onView: setInsightView, onSymbol: openInsight, holdings }}
        portfolios={portfolios} activeId={activeId} onSelect={setActiveId}
        onCreate={() => setPfDialog("create")}
        onRename={() => portfolio && setPfDialog("rename")}
        onDelete={() => portfolio && portfolios.length > 1 && setPfDialog("delete")} />
      {pfDialog === "create" && (
        <PromptDialog title="New portfolio" label="Name" placeholder="e.g. Crypto, Thai funds, Retirement"
          confirmLabel="Create" onSubmit={createPortfolio} onCancel={() => setPfDialog(null)} />
      )}
      {pfDialog === "rename" && portfolio && (
        <PromptDialog title="Rename portfolio" label="Name" initial={portfolio.name}
          confirmLabel="Rename" onSubmit={renamePortfolio} onCancel={() => setPfDialog(null)} />
      )}
      {pfDialog === "delete" && portfolio && (
        <ConfirmDialog title={`Delete "${portfolio.name}"?`} confirmLabel="Delete portfolio" danger
          onConfirm={deletePortfolio} onCancel={() => setPfDialog(null)}>
          <p>This deletes the portfolio and all of its <b>{txs.length} transactions</b>. This can't be undone.</p>
          <p>Its share of the cash goes back to unallocated.</p>
        </ConfirmDialog>
      )}
      <main className="main" ref={mainRef}>
        {mode === "insight" && (
          <div className="container">
            <InsightPage view={insightView} symbol={insight.symbol} onSymbol={openInsight} onLoaded={insightLoaded} holdings={holdings} refreshKey={refreshKey} />
          </div>
        )}
        {/* hidden, not unmounted: the pages keep their filters and forms */}
        <div className="container" hidden={mode === "insight"}>
          {showImport && pendingImport && (
            <ImportReview fileName={pendingImport.fileName} rows={pendingImport.rows} splits={pendingImport.splits}
              txs={pendingImport.txs} existing={txs}
              onConfirm={choices => commitImport(pendingImport.txs, pendingImport.fileName, choices)}
              onCancel={() => setPendingImport(null)} />
          )}
          {showImport && !pendingImport && (importing
            ? <div className="empty"><span className="spinner" /> Looking up each ticker (stock, Thai stock, crypto, Thai fund)…</div>
            : <Dropzone portfolioName={portfolio.name} onFile={handleFile} onManual={() => setManual(true)}
                existing={txs.length} onCancel={importOpen ? cancelImport : null} />)}
          {((hasData && !showImport) || isCash) && (
            <>
              <header className="page-head">
                <div>
                  <div className="page-kicker">{isCash ? "All your cash, in any currency"
                    : isAll ? `Main · all ${portfolios.length} portfolios combined` : portfolio?.name}</div>
                  <h1>{isCash ? "Cash" : pageTitle}</h1>
                </div>
                <div className="head-right">
                <div className={"fx-rate" + (fx.failed ? " fx-failed" : "")}
                  title={fx.at ? "Yahoo Finance THB=X · fetched " + fx.at.toLocaleTimeString() : "Yahoo Finance THB=X"}>
                  <span>1 USD = <b>{usdthb ? usdthb.toFixed(2) : "–"}</b> THB</span>
                  {fx.at && <span className="fx-at">· {fx.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>}
                  {fx.failed && <span className="fx-at">· couldn't fetch{usdthb ? ", showing last rate" : ""}</span>}
                  <button type="button" className={"fx-refresh" + (fx.loading ? " spinning" : "")} onClick={isCash ? refresh : () => { api.expireQuotes(); fetchFx(); }}
                    disabled={fx.loading} title={isCash ? "Fetch the latest exchange rates" : "Fetch the latest USD/THB rate"}><Icon.refresh /></button>
                </div>
                <div className="ccy-switch" title="Currency every total on this portfolio is shown in">
                  <span>Show in</span>
                  <div className="sim-modes">
                    {CURRENCIES.map(c => (
                      <button key={c} className={"sim-mode-btn" + (base === c ? " active" : "")} onClick={() => setBase(c)}>
                        {ccySym(c)} {c}
                      </button>
                    ))}
                  </div>
                </div>
                </div>
              </header>
              {isCash ? (
                <CashPage wallet={wallet} portfolios={portfolios} rates={rates} cv={cv} onSave={saveWallet} />
              ) : <>
              <div className="cards" ref={cardsRef}>
                <Card label={summary.anyLive || !txs.length ? "Current value (live)" : "Current value (from CSV)"}
                  value={summary.curValue} format={money} />
                <Card label="Net invested (buys − sells)" value={summary.netInvested} format={money}
                  infoTitle="Net invested · เงินลงทุนสุทธิ" info={<>
                    <p>เงินที่<b>ควักจากกระเป๋าจริง</b>ลบด้วยเงินที่<b>ถอนกลับมา</b>จากการขาย</p>
                    <p><b>= Σ Total paid ของทุก Buy − Σ Net proceeds ของทุก Sell</b></p>
                    <p>• ทั้งสองฝั่งนับค่าธรรมเนียม: ซื้อ = เงินที่จ่ายรวมค่าธรรมเนียม · ขาย = เงินที่ได้รับ<b>หลังหักค่าธรรมเนียม</b><br />
                      • ถ้ารายการขายไม่มี Net proceeds ใช้ Total received − fee หรือ ราคา × จำนวน − fee<br />
                      • รายการ Split ไม่นับ เพราะไม่มีเงินเข้าออก<br />
                      • แต่ละรายการแปลงสกุลเงินด้วยเรตของ<b>วันที่ทำรายการ</b></p>
                    <p><b>ต่างจาก cost basis:</b> ถ้าเคยขายทำกำไร ค่านี้จะต่ำกว่าต้นทุนของที่ถืออยู่ และติดลบได้ถ้าถอนกำไรออกมามากกว่าเงินที่ใส่</p>
                    <p>มูลค่าปัจจุบัน − Net invested = <b>กำไรรวม</b> ทั้งที่ขายแล้วและยังไม่ขาย</p>
                  </>} />
                <Card label="Unrealized P/L" value={summary.unreal} cls={plClass(summary.unreal)}
                  format={v => fmtSigned(v, base)}
                  delta={fmtPct(summary.unrealPct)} deltaCls={plClass(summary.unreal)} />
                <Card label="Realized P/L" value={realized.total} cls={plClass(realized.total)}
                  format={v => fmtSigned(v, base)}
                  delta={`Total P/L ${fmtSigned(realized.total + summary.unreal, base)}`}
                  deltaCls={plClass(realized.total + summary.unreal)}
                  infoTitle="Realized P/L · กำไรที่ขายแล้ว" info={<>
                    <p>กำไร/ขาดทุนจากส่วนที่<b>ขายไปแล้ว</b> คิดแบบ<b>ต้นทุนเฉลี่ย</b> (average cost)</p>
                    <p><b>= เงินที่ได้จากการขาย (หักค่าธรรมเนียม) − ต้นทุนเฉลี่ย × จำนวนที่ขาย</b></p>
                    <p>Unrealized คือส่วนที่ยังถืออยู่ · <b>Total P/L = Realized + Unrealized</b> ไม่นับซ้ำกัน
                      เพราะต้นทุนของส่วนที่ขายถูกตัดออกจาก cost basis แล้ว</p>
                    <p>ปันผลไม่รวมในตัวเลขนี้ · รายการขายทีละครั้งอยู่ในหน้า Holdings</p>
                  </>} />
              </div>

              <div className={"tab-page" + (tab === "tab-activity" ? " active" : "")} ref={el => (pageRefs.current["tab-activity"] = el)}>
                <ActivityPage active={tab === "tab-activity"} txs={txs} onChange={updateTxs} cv={cv} holdings={holdings}
                  portfolios={isAll ? portfolios : null} />
              </div>
              <div className={"tab-page" + (tab === "tab-holdings" ? " active" : "")} ref={el => (pageRefs.current["tab-holdings"] = el)}>
                <HoldingsPage active={tab === "tab-holdings"} holdings={holdings} machine={look.special === "jihanki"} onBase={setBase} packs={packs} onPacks={updatePacks} packsFailed={packsFailed}
                  cashBalances={cashBalances} cashShare={cashShare} rates={rates} onOpenCash={() => setActiveId(CASH_ID)} cv={cv} cashBase={cashBase} tags={tags} realized={realized} onOpenTicker={openTicker} onTagsChange={updateTags}
                  targets={targets[activeId] || {}} onSaveTargets={async (kind, t) => setTargets(await api.saveTargets(activeId, kind, t))} />
              </div>
              <div className={"tab-page" + (tab === "tab-performance" ? " active" : "")} ref={el => (pageRefs.current["tab-performance"] = el)}>
                <PerformancePage active={tab === "tab-performance"} perf={perf} streakStyle={look.streak} onStyle={() => setSettingsTab("streak")} />
              </div>
              <div className={"tab-page" + (tab === "tab-risk" ? " active" : "")} ref={el => (pageRefs.current["tab-risk"] = el)}>
                <RiskPage active={tab === "tab-risk"} perf={perf} />
              </div>
              <div className={"tab-page" + (tab === "tab-watchlist" ? " active" : "")} ref={el => (pageRefs.current["tab-watchlist"] = el)}>
                <WatchlistPage active={tab === "tab-watchlist"} holdings={holdings} notes={notes} setNotes={setNotes} refreshKey={refreshKey} onOpenTicker={openTicker} />
              </div>
              <div className={"tab-page" + (tab === "tab-dividends" ? " active" : "")} ref={el => (pageRefs.current["tab-dividends"] = el)}>
                <DividendsPage active={tab === "tab-dividends"} perf={perf} holdings={holdings} cv={cv} />
              </div>
              <div className={"tab-page" + (tab === "tab-simulate" ? " active" : "")} ref={el => (pageRefs.current["tab-simulate"] = el)}>
                <SimulatePage active={tab === "tab-simulate"} holdings={holdings} cashBase={cashBase} base={base}
                  targets={targets[activeId]} onOpenTargets={() => setTab("tab-holdings")} />
              </div>
              <div className={"tab-page" + (tab === "tab-goals" ? " active" : "")} ref={el => (pageRefs.current["tab-goals"] = el)}>
                <GoalsPage active={tab === "tab-goals"} pid={activeId} goals={goals[activeId] || EMPTY} onSave={saveGoals}
                  curValue={summary.curValue} cashBase={cashBase} base={base} cv={cv} txs={txs} perf={perf} />
              </div>
              </>}
            </>
          )}
        </div>
      </main>
      {settingsTab && (
        <SettingsDrawer onClose={closeSettings} tab={settingsTab} setTab={setSettingsTab} look={look} onChange={changeLook} />
      )}
      {backupOpen && (
        <BackupDialog onClose={() => setBackupOpen(false)} txs={txs} portfolios={portfolios} isAll={activeId === ALL_ID}
          viewName={activeId === ALL_ID ? "Main" : portfolio?.name || "portfolio"} />
      )}
      {detail && (
        <TickerDrawer key={detail.type + detail.ticker} ticker={detail.ticker} type={detail.type} onClose={() => setDetail(null)}
          txs={txs} holdings={holdings} realized={realized} notes={notes} tags={tags} base={base} onInsight={s => openInsight(s, "insight")} />
      )}
    </div>
    </ChartStyleContext.Provider>
  );
}
