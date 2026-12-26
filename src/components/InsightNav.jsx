import { useEffect, useMemo, useRef, useState } from "react";
import * as api from "../lib/api.js";
import { watchRows } from "../lib/assets.js";
import { viewOf, viewsFor } from "../lib/insight.js";
import { skinOf } from "../lib/appearance.js";
import { useSelectionPill } from "../hooks/selectionPill.js";
import { Icon } from "./common.jsx";
import PixelDust from "./PixelDust.jsx";

const ICONS = { insight: Icon.logo, figures: Icon.figures, financials: Icon.performance, analysts: Icon.goal, holdings: Icon.holdings, news: Icon.news, compare: Icon.compare, valuation: Icon.simulate };

/** Sidebar of the Insight mode: its pages (a fund has other ones than a company), then the stocks and ETFs on the open portfolio's Watchlist page
 *  (held ones included) and the ones opened recently. */
export default function InsightNav({ view: chosen, onView, fund, symbol, onSymbol, holdings, recent, look }) {
  const [watch, setWatch] = useState([]);
  useEffect(() => { api.loadWatchlist().then(l => setWatch(Array.isArray(l) ? l : [])); }, []);
  const groups = useMemo(() => {
    const seen = new Set();
    const fresh = list => list.filter(s => !seen.has(s) && seen.add(s));
    return [
      ["Watchlist", fresh(watchRows(holdings, watch).filter(r => r.type === "stock" || r.type === "etf").map(r => r.symbol))],
      ["Recent", fresh(recent)],
    ].filter(([, list]) => list.length);
  }, [holdings, watch, recent]);

  const skin = useMemo(() => ({ ...skinOf(look.tabColor), look: look.tabLook }), [look.tabColor, look.tabLook]);
  const ref = useRef(null), pill = useRef(null);
  const listed = groups.some(([, list]) => list.includes(symbol));
  useSelectionPill(ref, pill, ".pf-item.active", skin, [symbol, groups, skin], look.move);

  const views = viewsFor(!!fund), view = viewOf(chosen, !!fund);
  const viewRef = useRef(null), viewPill = useRef(null);
  useSelectionPill(viewRef, viewPill, ".tab-btn.active", skin, [view, fund, skin], look.move);
  // on a phone the sidebar is one long row
  useEffect(() => { viewRef.current.querySelector(".active")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [view]);

  return (<>
    <nav className="nav in-views" ref={viewRef} aria-label="Insight pages" data-look={look.tabLook} style={{ "--tab": look.tabColor, "--on": skin.on }}>
      <div className="sel-pill" ref={viewPill} data-look={look.tabLook} data-fx={look.idleFx} style={{ "--pill": skin.rgb }}>{look.idleFx === "dust" && <PixelDust palette={skin.dust} />}</div>
      {views.map(([k, label]) => { const I = ICONS[k]; return (
        <button key={k} type="button" className={"tab-btn" + (k === view ? " active" : "")} aria-current={k === view ? "page" : undefined} onClick={() => onView(k)}><I /><span>{label}</span></button>
      ); })}
    </nav>
    <nav className="pf-section in-nav" ref={ref} aria-label="Stocks" data-look={look.tabLook} style={{ "--pf": skin.rgb, "--on": skin.on }}>
      {listed && <div className="sel-pill" ref={pill} data-look={look.tabLook} data-fx={look.idleFx} style={{ "--pill": skin.rgb }}>{look.idleFx === "dust" && <PixelDust palette={skin.dust} />}</div>}
      {groups.map(([label, list]) => [
        <div className="nav-label" key={"g-" + label}>{label}</div>,
        ...list.map(s => (
          <div key={s} className={"pf-item" + (s === symbol ? " active" : "")}>
            <button type="button" className="pf-btn" aria-current={s === symbol || undefined} onClick={() => onSymbol(s)}><span className="pf-dot" /><span className="pf-name">{s}</span></button>
          </div>
        )),
      ])}
    </nav>
  </>);
}
