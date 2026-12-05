import { useRef } from "react";
import { animate, stagger } from "animejs";
import { fmtUSD } from "../lib/portfolio.js";
import { useAnime } from "../hooks/anime.js";
import { CountUp } from "./common.jsx";

/** Pie filter chips (persisted unchecked set lives in the parent). */
export function PieFilter({ items, colorOf, unchecked, onToggle }) {
  return (
    <div className="pie-filter">
      {items.map(name => {
        const off = unchecked.has(name);
        return (
          <label key={name} className={off ? "off" : ""}>
            <input type="checkbox" checked={!off} onChange={() => onToggle(name)} />
            <span className="swatch" style={{ background: colorOf(name) }} />{name}
          </label>
        );
      })}
    </div>
  );
}

/**
 * Donut chart + legend. items: [{ name, value }]. Slices sweep in clockwise one after another
 * and the total counts up (anime.js) whenever the data changes while visible.
 */
export default function Donut({ id, items, colorOf, active, emptyText = "No data" }) {
  const sorted = items.slice().sort((a, b) => b.value - a.value);
  const total = sorted.reduce((s, p) => s + p.value, 0);
  const R = 15.9155, C = 100; // circumference = 100 → percent-based dasharray
  let offset = 25;
  const slices = sorted.map(p => {
    const pct = p.value / total * 100;
    const s = { ...p, pct, offset, color: colorOf(p.name) };
    offset -= pct;
    return s;
  });

  const ref = useRef(null);
  const sig = slices.map(s => s.name + ":" + s.pct.toFixed(3)).join("|");
  useAnime(ref, () => {
    animate(".slice", {
      strokeDasharray: { from: "0 100" }, duration: 700, ease: "outCubic", delay: stagger(90),
    });
    animate(".donut-svg", { rotate: { from: -40, to: 0 }, scale: { from: 0.9, to: 1 }, duration: 900, ease: "outQuart" });
    animate(".legend .row", { opacity: { from: 0, to: 1 }, x: { from: 8, to: 0 }, duration: 400, delay: stagger(40, { start: 150 }) });
  }, [sig], active && total > 0);

  return (
    <div className="donut-wrap" ref={ref}>
      <svg id={id} className="donut-svg" width="180" height="180" viewBox="0 0 42 42">
        {total > 0 && slices.map(s => (
          <circle key={s.name} className="slice" cx="21" cy="21" r={R} fill="transparent" stroke={s.color} strokeWidth="5"
            strokeDasharray={`${s.pct} ${C - s.pct}`} strokeDashoffset={s.offset} />
        ))}
        {total > 0 && <>
          <text x="21" y="20.4" textAnchor="middle" className="donut-total">
            <CountUpText value={total} />
          </text>
          <text x="21" y="24.3" textAnchor="middle" className="donut-total-lbl">TOTAL</text>
        </>}
      </svg>
      <div className="legend">
        {total > 0 ? slices.map(s => (
          <div className="row" key={s.name}>
            <span className="swatch" style={{ background: s.color }} />
            <span>{s.name}</span><span className="pct">{s.pct.toFixed(1)}%</span>
          </div>
        )) : <div className="empty">{emptyText}</div>}
      </div>
    </div>
  );
}

// <tspan> version of CountUp for use inside SVG <text>
function CountUpText({ value }) {
  return <CountUp value={value} format={v => "$" + fmtUSD(v)} as="tspan" />;
}
