import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import * as api from "./lib/api.js";
import { computeHoldings, applyLivePrices, computeSummary, fmtUSD, fmtPct, plClass, loadPref, savePref } from "./lib/portfolio.js";
import { computePerformance } from "./lib/performance.js";
import { parseCSV, detectColumns, buildTransactions } from "./lib/parse.js";
import { useAnime, fadeUp, REDUCED_MOTION } from "./hooks/anime.js";
import { Card } from "./components/common.jsx";
import Sidebar, { TABS } from "./components/Sidebar.jsx";
import Dropzone from "./components/Dropzone.jsx";
import ActivityPage from "./pages/ActivityPage.jsx";
import HoldingsPage from "./pages/HoldingsPage.jsx";
import PerformancePage from "./pages/PerformancePage.jsx";
import SimulatePage from "./pages/SimulatePage.jsx";

export default function App() {
  // ---------- Data ----------
  const [txs, setTxs] = useState([]);
  const [fileName, setFileName] = useState("");
  const [quotes, setQuotes] = useState({});
  const [quotesAt, setQuotesAt] = useState(null);
  const [cash, setCash] = useState({ USD: "0", THB: "0" });  // raw input strings
  const [usdthb, setUsdthb] = useState(null);                 // THB per 1 USD
  const [notes, setNotes] = useState({});
  const [tags, setTags] = useState({});
  const [refreshKey, setRefreshKey] = useState(0);
  const [perf, setPerf] = useState(null);                     // { txs, rk, status, data?, error? }
  const [tab, setTabState] = useState(() => {
    const t = loadPref("activeTab", "tab-activity");
    return TABS.some(x => x.id === t) ? t : "tab-activity";
  });
  const setTab = useCallback(t => { setTabState(t); savePref("activeTab", t); }, []);

  // Initial load: saved transactions, cash, FX rate, notes, tags
  useEffect(() => {
    api.loadSavedTransactions().then(saved => { if (saved) { setTxs(saved.txs); setFileName(saved.fileName); } });
    api.loadCash().then(c => setCash({ USD: String(c.USD ?? 0), THB: String(c.THB ?? 0) }));
    api.fetchUsdThb().then(setUsdthb);
    api.loadNotes().then(n => setNotes(n || {}));
    api.loadTags().then(t => setTags(t || {}));
  }, []);

  // ---------- Derived ----------
  const baseHoldings = useMemo(() => computeHoldings(txs), [txs]);
  const tickersKey = baseHoldings.map(p => p.ticker).join(",");
  const holdings = useMemo(() => applyLivePrices(baseHoldings, quotes), [baseHoldings, quotes]);
  const summary = useMemo(() => computeSummary(txs, holdings), [txs, holdings]);
  const live = Object.keys(quotes).length > 0 && quotesAt != null;
  const cashUSD = (+cash.USD || 0) + (usdthb ? (+cash.THB || 0) / usdthb : 0);
  const hasData = txs.length > 0;

  // Live quotes whenever the set of tickers changes or "Refresh prices" is pressed
  useEffect(() => {
    if (!tickersKey) return;
    let cancelled = false;
    api.fetchQuotes(tickersKey.split(",")).then(({ quotes, at }) => {
      if (cancelled) return;
      setQuotes(quotes); setQuotesAt(Object.keys(quotes).length ? at : null);
    });
    return () => { cancelled = true; };
  }, [tickersKey, refreshKey]);

  // Performance is heavy (fetches years of history) → compute lazily when its page is open.
  // The request keeps running if you leave the page; only a newer request (new data or
  // "Refresh prices") supersedes it. A failed request is retried on the next visit.
  const perfReq = useRef(null);
  useEffect(() => {
    if (tab !== "tab-performance" || !txs.length) return;
    const cur = perfReq.current;
    if (cur && cur.txs === txs && cur.rk === refreshKey && !cur.failed) return;
    const req = { txs, rk: refreshKey, failed: false };
    perfReq.current = req;
    setPerf({ txs, rk: refreshKey, status: "loading" });
    computePerformance(txs)
      .then(data => { if (perfReq.current === req) setPerf({ txs, rk: refreshKey, status: "ok", data }); })
      .catch(e => {
        req.failed = true;
        if (perfReq.current === req) setPerf({ txs, rk: refreshKey, status: "error", error: e.message });
      });
  }, [tab, txs, refreshKey]);

  // ---------- Actions ----------
  const updateTxs = useCallback(next => {
    const sorted = next.slice().sort((a, b) => a.date - b.date);
    setTxs(sorted);
    api.saveTransactions(sorted, fileName);
  }, [fileName]);

  const handleFile = useCallback(file => {
    const reader = new FileReader();
    reader.onload = e => {
      const rows = parseCSV(e.target.result);
      const det = detectColumns(rows);
      if (!det) { alert("Could not find columns for date / ticker / action in this CSV. Check the header row."); return; }
      const parsed = buildTransactions(rows, det);
      if (!parsed.length) { alert("Header found, but no valid transaction rows could be parsed."); return; }
      setTxs(parsed); setFileName(file.name);
      api.saveTransactions(parsed, file.name);
    };
    reader.readAsText(file, "UTF-8");
  }, []);

  const reset = () => { setTxs([]); setFileName(""); setQuotes({}); setQuotesAt(null); setPerf(null); perfReq.current = null; };
  const refresh = () => setRefreshKey(k => k + 1);

  const updateTags = useCallback(next => { setTags(next); api.saveTags(next); }, []);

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
    <div className={"app" + (hasData ? " has-data" : "")}>
      <Sidebar tab={tab} setTab={setTab} hasData={hasData} live={live} quotesAt={quotesAt}
        onRefresh={refresh} onReset={reset} />
      <main className="main" ref={mainRef}>
        <div className="container">
          {!hasData && <Dropzone onFile={handleFile} />}
          {hasData && (
            <>
              <header className="page-head"><h1>{pageTitle}</h1></header>
              <div className="cards" ref={cardsRef}>
                <Card label={summary.anyLive ? "Current value (live)" : "Current value (from CSV)"}
                  value={summary.curValue} format={v => "$" + fmtUSD(v)} />
                <Card label="Net invested (buys − sells)" value={summary.netInvested} format={v => "$" + fmtUSD(v)} />
                <Card label="Unrealized P/L" value={summary.unreal} cls={plClass(summary.unreal)}
                  format={v => (v >= 0 ? "+$" : "-$") + fmtUSD(Math.abs(v))}
                  delta={fmtPct(summary.unrealPct)} deltaCls={plClass(summary.unreal)} />
              </div>

              <div className={"tab-page" + (tab === "tab-activity" ? " active" : "")} ref={el => (pageRefs.current["tab-activity"] = el)}>
                <ActivityPage active={tab === "tab-activity"} txs={txs} onChange={updateTxs} />
              </div>
              <div className={"tab-page" + (tab === "tab-holdings" ? " active" : "")} ref={el => (pageRefs.current["tab-holdings"] = el)}>
                <HoldingsPage active={tab === "tab-holdings"} holdings={holdings} cash={cash} setCash={setCash}
                  usdthb={usdthb} cashUSD={cashUSD} notes={notes} setNotes={setNotes} tags={tags} onTagsChange={updateTags} />
              </div>
              <div className={"tab-page" + (tab === "tab-performance" ? " active" : "")} ref={el => (pageRefs.current["tab-performance"] = el)}>
                <PerformancePage active={tab === "tab-performance"} perf={perf} />
              </div>
              <div className={"tab-page" + (tab === "tab-simulate" ? " active" : "")} ref={el => (pageRefs.current["tab-simulate"] = el)}>
                <SimulatePage active={tab === "tab-simulate"} holdings={holdings} cashUSD={cashUSD} quotes={quotes} />
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
