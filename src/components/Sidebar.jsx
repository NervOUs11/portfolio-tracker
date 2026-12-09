import { useLayoutEffect, useRef } from "react";
import { animate, stagger } from "animejs";
import { Icon } from "./common.jsx";
import { useAnime, REDUCED_MOTION } from "../hooks/anime.js";
import { CASH_ID } from "../lib/wallet.js";

export const TABS = [
  { id: "tab-activity", label: "Activity", icon: Icon.activity, group: "Overview" },
  { id: "tab-holdings", label: "Holdings", icon: Icon.holdings, group: "Overview" },
  { id: "tab-performance", label: "Performance", icon: Icon.performance, group: "Overview" },
  { id: "tab-risk", label: "Risk", icon: Icon.risk, group: "Overview" },
  { id: "tab-watchlist", label: "Watchlist", icon: Icon.watchlist, group: "Overview" },
  { id: "tab-dividends", label: "Dividends", icon: Icon.dividends, group: "Income" },
  { id: "tab-goals", label: "Goals", icon: Icon.goal, group: "Tools" },
  { id: "tab-simulate", label: "Simulate", icon: Icon.simulate, group: "Tools" },
];

export const ALL_ID = "__all__"; // "Main": every portfolio combined

export default function Sidebar({ tab, setTab, hasData, live, quotesAt, onRefresh, onReset,
  portfolios, activeId, onSelect, onCreate, onRename, onDelete, onBackup, cashMode = false }) {
  const navRef = useRef(null);
  const pillRef = useRef(null);
  const ref = useRef(null);

  // Sidebar items slide in once on load
  useAnime(ref, () => {
    // children of .tab-btn (not the button itself) so the button's own "no data" dimming is untouched
    animate(".brand, .nav-label, .tab-btn > *", {
      opacity: { from: 0, to: 1 }, x: { from: -14, to: 0 }, duration: 500, ease: "outQuart", delay: stagger(45),
    });
  }, []);

  // Selection pill glides from the previous item to the active one (anime.js elastic ease).
  // Not scope-reverted on change: it must start from where it currently is.
  useLayoutEffect(() => {
    const btn = navRef.current?.querySelector(`.tab-btn[data-tab="${tab}"]`);
    const pill = pillRef.current;
    if (!btn || !pill) return;
    const to = { x: btn.offsetLeft, y: btn.offsetTop, width: btn.offsetWidth, height: btn.offsetHeight };
    const first = pill.dataset.placed !== "1";
    pill.dataset.placed = "1";
    const anim = animate(pill, { ...to, duration: first || REDUCED_MOTION ? 0 : 560, ease: "outElastic(1, .8)" });
    return () => anim.pause();
  }, [tab, hasData]);

  let lastGroup = null;
  return (
    <aside className="sidebar" ref={ref}>
      <div className="brand">
        <div className="brand-icon"><Icon.logo /></div>
        <div className="brand-text">
          <div className="brand-name">Portfolio</div>
          <div className="brand-sub">Stocks · ETFs · Thai funds · Crypto</div>
        </div>
      </div>
      <div className="pf-section">
        <div className="nav-label">Portfolios</div>
        <div className={"pf-item pf-all" + (activeId === ALL_ID ? " active" : "")}>
          <button className="pf-btn" onClick={() => onSelect(ALL_ID)} title="Every portfolio combined">
            <span className="pf-dot" /><span className="pf-name">Main</span>
            <span className="pf-ccy">ALL {portfolios.length}</span>
          </button>
        </div>
        <div className={"pf-item pf-cash" + (activeId === CASH_ID ? " active" : "")}>
          <button className="pf-btn" onClick={() => onSelect(CASH_ID)} title="Cash wallet: balances in any currency, shared out to portfolios">
            <span className="pf-dot" /><span className="pf-name">Cash</span>
            <span className="pf-ccy">WALLET</span>
          </button>
        </div>
        {portfolios.map(p => {
          const on = p.id === activeId;
          return (
            <div key={p.id} className={"pf-item" + (on ? " active" : "")}>
              <button className="pf-btn" onClick={() => onSelect(p.id)} title={p.name}>
                <span className="pf-dot" /><span className="pf-name">{p.name}</span>
                <span className="pf-ccy">{p.baseCurrency}</span>
              </button>
              {on && <button className="pf-icon" title="Rename portfolio" onClick={onRename}><Icon.edit /></button>}
              {on && portfolios.length > 1 && <button className="pf-icon pf-del" title="Delete portfolio" onClick={onDelete}><Icon.del /></button>}
            </div>
          );
        })}
        <button className="side-action pf-new" onClick={onCreate}><Icon.plus /><span>New portfolio</span></button>
      </div>
      <nav className="nav" ref={navRef} style={cashMode ? { display: "none" } : undefined}>
        {hasData && <div className="nav-pill" ref={pillRef} />}
        {TABS.map(t => {
          const label = t.group !== lastGroup ? <div className="nav-label" key={"g-" + t.group}>{t.group}</div> : null;
          lastGroup = t.group;
          const I = t.icon;
          return [label,
            <button key={t.id} data-tab={t.id} className={"tab-btn" + (tab === t.id ? " active" : "")}
              onClick={() => setTab(t.id)}>
              <I /><span>{t.label}</span>
            </button>];
        })}
      </nav>
      {!hasData && onBackup && (
        <div className="sidebar-foot">
          <button className="side-action" onClick={onBackup}><Icon.backup /><span>Backup & export</span></button>
        </div>
      )}
      {hasData && (
        <div className="sidebar-foot">
          <button className="side-action" onClick={onRefresh}><Icon.refresh /><span>Refresh prices</span></button>
          {onBackup && <button className="side-action" onClick={onBackup}><Icon.backup /><span>Backup & export</span></button>}
          {onReset && <button className="side-action" onClick={onReset}><Icon.upload /><span>Add a CSV to this portfolio</span></button>}
          <div id="priceStatus" className={live ? "pos" : ""}>
            {live
              ? "Live prices (Yahoo Finance · Thai funds: Finnomena) · updated " + quotesAt.toLocaleTimeString()
              : "No live prices yet — run `npm run dev` with internet access for live prices"}
          </div>
        </div>
      )}
    </aside>
  );
}
