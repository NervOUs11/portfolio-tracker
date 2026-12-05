import { useLayoutEffect, useRef } from "react";
import { animate, stagger } from "animejs";
import { Icon } from "./common.jsx";
import { useAnime, REDUCED_MOTION } from "../hooks/anime.js";

export const TABS = [
  { id: "tab-activity", label: "Activity", icon: Icon.activity, group: "Overview" },
  { id: "tab-holdings", label: "Holdings", icon: Icon.holdings, group: "Overview" },
  { id: "tab-performance", label: "Performance", icon: Icon.performance, group: "Overview" },
  { id: "tab-simulate", label: "Simulate", icon: Icon.simulate, group: "Tools" },
];

export default function Sidebar({ tab, setTab, hasData, live, quotesAt, onRefresh, onReset }) {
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
          <div className="brand-sub">Stock Transaction Tracker</div>
        </div>
      </div>
      <nav className="nav" ref={navRef}>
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
      {hasData && (
        <div className="sidebar-foot">
          <button className="side-action" onClick={onRefresh}><Icon.refresh /><span>Refresh prices</span></button>
          <button className="side-action" onClick={onReset}><Icon.upload /><span>Load another file</span></button>
          <div id="priceStatus" className={live ? "pos" : ""}>
            {live
              ? "Live prices from Yahoo Finance · updated " + quotesAt.toLocaleTimeString()
              : "Using snapshot values from the CSV — run `npm run dev` for live Yahoo Finance prices"}
          </div>
        </div>
      )}
    </aside>
  );
}
