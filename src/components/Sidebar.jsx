import { useMemo, useRef } from "react";
import { animate, stagger } from "animejs";
import { Icon } from "./common.jsx";
import { useAnime } from "../hooks/anime.js";
import { CASH_ID } from "../lib/wallet.js";
import { skinOf } from "../lib/appearance.js";
import { useSelectionPill } from "../hooks/selectionPill.js";
import InsightNav from "./InsightNav.jsx";
import PixelDust, { DUST_YELLOW } from "./PixelDust.jsx";

// Highlight colours: `rgb` tints the pill (CSS --pill), `dust` colours its pixels
const SKIN_CASH = { rgb: "255,214,10", on: "#000000", dust: DUST_YELLOW };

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
  portfolios, activeId, onSelect, onCreate, onRename, onDelete, onBackup, onSettings, look, cashMode = false, mode, onMode, insight }) {
  const portfolioSkin = useMemo(() => ({ ...skinOf(look.pfColor), look: look.pfLook }), [look.pfColor, look.pfLook]);
  const tabSkin = useMemo(() => ({ ...skinOf(look.tabColor), look: look.tabLook }), [look.tabColor, look.tabLook]);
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

  // Selection highlights: how they move and what they do at rest is chosen in Settings
  useSelectionPill(navRef, pillRef, `.tab-btn[data-tab="${tab}"]`, tabSkin, [tab, hasData, tabSkin], look.move);
  const pfRef = useRef(null);
  const pfPillRef = useRef(null);
  const pfSkin = useMemo(() => (activeId === CASH_ID ? { ...SKIN_CASH, look: look.pfLook } : portfolioSkin), [activeId === CASH_ID, portfolioSkin]);
  useSelectionPill(pfRef, pfPillRef, ".pf-item.active", pfSkin, [activeId, portfolios.length, pfSkin], look.move);

  const settings = <button className="side-action" onClick={onSettings} title="Settings"><Icon.settings /><span>Settings</span></button>;
  const inInsight = mode === "insight"; // the portfolio lists stay mounted, hidden, so their highlights keep their place
  let lastGroup = null;
  return (
    <aside className="sidebar" ref={ref} data-card={look.sideMaterial}>
      <div className="brand">
        <div className="brand-icon"><Icon.logo /></div>
        <div className="brand-text">
          <div className="brand-name">Portfolio</div>
          <div className="brand-sub">Stocks · ETFs · Thai funds · Crypto</div>
        </div>
      </div>
      <div className="sim-modes mode-toggle" role="group" aria-label="Mode">
        {[["portfolio", "Portfolio"], ["insight", "Insight"]].map(([k, l]) => (
          <button key={k} type="button" aria-pressed={mode === k} className={"sim-mode-btn" + (mode === k ? " active" : "")} onClick={() => onMode(k)}>{l}</button>
        ))}
      </div>
      {inInsight && <InsightNav {...insight} look={look} />}
      <div className="pf-section" ref={pfRef} data-look={look.pfLook} style={{ display: inInsight ? "none" : undefined, "--pf": portfolioSkin.rgb, "--on": pfSkin.on }}>
        <div className="nav-label">Portfolios</div>
        <div className="sel-pill" ref={pfPillRef} data-look={look.pfLook} data-fx={look.idleFx} style={{ "--pill": pfSkin.rgb }}>{look.idleFx === "dust" && <PixelDust palette={pfSkin.dust} />}</div>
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
      <nav className="nav" ref={navRef} data-look={look.tabLook} style={{ "--tab": look.tabColor, "--on": tabSkin.on, display: cashMode || inInsight ? "none" : undefined }}>
        {hasData && <div className="sel-pill" ref={pillRef} data-look={look.tabLook} data-fx={look.idleFx} style={{ "--pill": tabSkin.rgb }}>{look.idleFx === "dust" && <PixelDust palette={tabSkin.dust} />}</div>}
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
      {inInsight && (
        <div className="sidebar-foot">
          <button className="side-action" onClick={onRefresh}><Icon.refresh /><span>Refresh prices</span></button>
          {settings}
        </div>
      )}
      {!inInsight && !hasData && (
        <div className="sidebar-foot">
          {onBackup && <button className="side-action" onClick={onBackup}><Icon.backup /><span>Backup & export</span></button>}
          {settings}
        </div>
      )}
      {!inInsight && hasData && (
        <div className="sidebar-foot">
          <button className="side-action" onClick={onRefresh}><Icon.refresh /><span>Refresh prices</span></button>
          {onBackup && <button className="side-action" onClick={onBackup}><Icon.backup /><span>Backup & export</span></button>}
          {onReset && <button className="side-action" onClick={onReset}><Icon.upload /><span>Add a CSV to this portfolio</span></button>}
          {settings}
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
