import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CHART_COLORS as C } from "../lib/portfolio.js";
import { axisSteps } from "../lib/insight.js";
import { useChartStyle } from "../lib/chartStyle.js";
import SeriesShape, { SideLine } from "./SeriesShape.jsx";
import { hideTip, showTip } from "./common.jsx";

/** Points every few pixels along the line: the pixel style holds a value until the next point, which would draw stairs here. */
const dense = pts => pts.flatMap(([x, y], i) => {
  if (!i) return [[x, y]];
  const [px, py] = pts[i - 1], n = Math.max(1, Math.round((x - px) / 2.5));
  return Array.from({ length: n }, (_, k) => [px + ((x - px) * (k + 1)) / n, py + ((y - py) * (k + 1)) / n]);
});
const PAD = { l: 10, r: 54, t: 14, b: 26 }, H = 230, LABEL = 62;

/**
 * A few lines over a handful of dates, drawn at their real size in pixels.
 * points: [{ label, x?, values: { id: number | null } }], x placing it (evenly when left out); series: [{ id, name, color }],
 * the first with a fill when it is the only one; mark: a dashed level; fmt: number → axis and tooltip text; label: for screen readers
 */
export default function LineChart({ points, series, fmt, mark = null, label }) {
  const box = useRef(null), styleId = useChartStyle();
  const [W, setW] = useState(0), [hover, setHover] = useState(null);
  useLayoutEffect(() => {
    const measure = () => setW(Math.round(box.current.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => hideTip, []);

  const geo = useMemo(() => {
    if (!W) return null;
    const all = [...points.flatMap(p => series.map(s => p.values[s.id])), mark].filter(v => v != null);
    const ticks = axisSteps(Math.min(0, ...all), Math.max(...all, 0)), lo = ticks[0], hi = ticks.at(-1);
    const bottom = H - PAD.b, Y = v => PAD.t + (bottom - PAD.t) * (1 - (v - lo) / (hi - lo));
    const at = points.map((p, i) => p.x ?? i), span = at.at(-1) - at[0] || 1;
    const xs = at.map(v => PAD.l + 14 + ((W - PAD.l - PAD.r - 28) * (v - at[0])) / span);
    const labels = []; // from the newest back, leaving out those without room
    for (let i = points.length - 1; i >= 0; i--) if (!labels.length || xs[labels.at(-1)] - xs[i] >= LABEL) labels.push(i);
    // a missing value breaks a line
    const lines = series.map(s => {
      const parts = [[]];
      points.forEach((p, i) => { if (p.values[s.id] == null) parts.push([]); else parts.at(-1).push([xs[i], Y(p.values[s.id])]); });
      return { ...s, parts: parts.filter(p => p.length).map(p => (styleId === "pixel" ? dense(p) : p)) };
    });
    return { ticks, Y, xs, labels, lines };
  }, [points, series, mark, W, styleId]);

  const onMove = e => {
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left;
    const i = geo.xs.reduce((best, v, k) => (Math.abs(v - x) < Math.abs(geo.xs[best] - x) ? k : best), 0);
    setHover(i);
    showTip(e, `<b>${points[i].label}</b>` + series.map(s => `<br><span style="color:${s.color}">●</span> ${s.name}: <b>${points[i].values[s.id] == null ? "–" : fmt(points[i].values[s.id])}</b>`).join(""));
  };
  const leave = () => { setHover(null); hideTip(); };
  return (
    <div ref={box} style={{ minHeight: H }}>
      {geo && (
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="sc-svg" role="img" aria-label={label}
          onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={leave} onPointerCancel={leave}>
          {geo.ticks.map(v => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={geo.Y(v)} y2={geo.Y(v)} stroke={v === 0 ? C.axis : C.grid} />
              <text x={W - PAD.r + 8} y={geo.Y(v) + 4} className="axis-text">{fmt(v)}</text>
            </g>
          ))}
          {geo.labels.map(i => <text key={i} x={Math.max(LABEL / 2, geo.xs[i])} y={H - 7} textAnchor="middle" className="axis-text">{points[i].label}</text>)}
          {mark != null && <line x1={PAD.l} x2={W - PAD.r} y1={geo.Y(mark)} y2={geo.Y(mark)} stroke="var(--text)" strokeOpacity=".7" strokeDasharray="5 5" />}
          {geo.lines.map(s => s.parts.map((pts, k) => (
            <g key={s.id + k}>
              {pts.length > 1 && (series.length === 1
                ? ["back", "front"].map(part => <SeriesShape key={part} part={part} styleId={styleId} pts={pts} y0={geo.Y(0)} color={s.color} width={2} />)
                : styleId === "rounded" ? <SeriesShape part="front" styleId={styleId} pts={pts} y0={geo.Y(0)} color={s.color} width={2} />
                : <SideLine styleId={styleId} pts={pts} y0={geo.Y(0)} color={s.color} width={2} />)}
              {styleId !== "pixel" && pts.map(([x, y]) => <circle key={x} cx={x} cy={y} r={styleId === "thin" ? 2.5 : 4} fill={s.color} stroke={C.dotStroke} strokeWidth="1.5" />)}
            </g>
          )))}
          {hover != null && geo.xs[hover] != null && <line x1={geo.xs[hover]} x2={geo.xs[hover]} y1={PAD.t} y2={H - PAD.b} stroke={C.cursor} />}
        </svg>
      )}
    </div>
  );
}
