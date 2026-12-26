import { useLayoutEffect, useRef, useState } from "react";
import { spreadLabels } from "../lib/insight.js";

/**
 * One scale from 0 for a DCF: the earnings and the terminal value end to end (= fair value), the margin of safety hatched
 * over their end, and the price now. The labels below are joined to their place on the bar, or listed when it is too narrow.
 * r: from dcf(), or `share` of firmDcf(), whose net cash is a third part and whose net debt covers the end of the bar; price: now, or null; money: number → text; marginText: "25%"
 */
export default function PriceBar({ r, price, money, marginText }) {
  const box = useRef(null);
  const [fit, setFit] = useState({ width: 0, lefts: null, centers: null });
  const parts = r.earned + r.terminal + Math.max(0, r.net || 0), max = Math.max(parts, price || 0), at = v => (v / max) * 100;
  const marks = [
    { id: "price", label: `Price with ${marginText} margin`, value: r.price },
    { id: "fair", label: "Fair value", value: r.fair },
    price > 0 && { id: "now", label: "Price now", value: price },
  ].filter(Boolean).sort((a, b) => a.value - b.value);

  const measure = () => {
    const width = box.current.clientWidth;
    const widths = [...box.current.querySelectorAll(".pb-label")].map(el => el.offsetWidth);
    const lefts = spreadLabels(marks.map(m => (at(m.value) / 100) * width), widths, width, 20);
    const next = { width, lefts, centers: lefts && lefts.map((l, i) => l + widths[i] / 2) };
    setFit(old => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  };
  const placed = fit.lefts?.length === marks.length; // not yet measured again when the price has just arrived
  const latest = useRef(measure);
  latest.current = measure;
  useLayoutEffect(() => { latest.current(); });
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => latest.current()); // also when the font arrives and the labels change width
    ro.observe(box.current);
    box.current.querySelectorAll(".pb-label").forEach(el => ro.observe(el));
    return () => ro.disconnect();
  }, [marks.length]);

  return (
    <div className="pb" ref={box}>
      <div className="pb-bar" role="img" aria-label={marks.map(m => `${m.label} ${money(m.value)}`).join(", ")}>
        <div className="pb-fill">
          <div className="pb-earned" style={{ width: at(r.earned) + "%" }} />
          <div className="pb-terminal" style={{ width: at(r.terminal) + "%" }} />
          {r.net > 0 && <div className="pb-net" style={{ width: at(r.net) + "%" }} />}
          {price > parts && <div className="pb-gap" />}
          {r.net < 0 && <div className="pb-owed" style={{ left: at(r.fair) + "%", width: at(-r.net) + "%" }} />}
          <div className="pb-margin" style={{ left: at(r.price) + "%", width: at(r.fair - r.price) + "%" }} />
        </div>
        {marks.map(m => <i key={m.id} className={"pb-tick " + m.id} style={{ left: at(m.value) + "%" }} />)}
      </div>
      {placed && (
        <svg className="pb-lines" width={fit.width} height="24" aria-hidden="true">
          {marks.map((m, i) => { const x = (at(m.value) / 100) * fit.width; return <path key={m.id} d={`M${x} 0V6L${fit.centers[i]} 18V24`} />; })}
        </svg>
      )}
      <dl className={"pb-labels" + (placed ? " placed" : "")}>
        {marks.map((m, i) => (
          <div key={m.id} className={"pb-label " + m.id} style={placed ? { left: fit.lefts[i] } : undefined}>
            <dt><i className={"pb-key " + m.id} />{m.label}</dt><dd>{money(m.value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
