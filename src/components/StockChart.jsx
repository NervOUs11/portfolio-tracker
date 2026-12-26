import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as api from "../lib/api.js";
import { fmtPct, CHART_COLORS as C } from "../lib/portfolio.js";
import { filterChart } from "../lib/performance.js";
import { axisSteps, dateTicks, sessionTicks, zoned } from "../lib/insight.js";
import { useChartStyle } from "../lib/chartStyle.js";
import SeriesShape from "./SeriesShape.jsx";
import { showTip, hideTip } from "./common.jsx";

const INTRADAY = { "1d": "every 2 minutes", "5d": "every 15 minutes", "1m": "every 30 minutes", "3m": "every hour" };
const GAP = 5 * 60e3;
const PAD = { l: 8, r: 58, t: 12, b: 26 };

/**
 * Price chart of the Insight mode. Up to 3 months it uses prices within the day, in the exchange's own time; longer
 * ranges use the daily closes in hist ({ status, series: [{ date, close }] }), as do 1 and 3 months when Yahoo has no
 * finer prices. Drawn at its real size in pixels, so a wider chart gets more time labels instead of larger ones.
 */
export default function StockChart({ symbol, range, hist, refreshKey, money }) {
  const [fine, setFine] = useState({ key: "", status: "loading" });
  const key = symbol + " " + range, isFine = range in INTRADAY;
  useEffect(() => {
    if (!isFine) return;
    let cancelled = false;
    api.fetchIntraday(symbol, range)
      .then(data => { if (!cancelled) setFine({ key, status: "ok", data }); })
      .catch(() => { if (!cancelled) setFine(f => (f.key === key && f.status === "ok" ? f : { key, status: "error" })); });
    return () => { cancelled = true; };
  }, [symbol, range, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const view = useMemo(() => {
    if (isFine) {
      if (fine.key !== key) return { status: "loading" };
      if (fine.status === "ok") {
        const { points, previousClose, timezone, session } = fine.data;
        const fits = range === "1d" && session && points[0].t >= session.start && points.at(-1).t <= session.end;
        return { status: "ok", points, before: previousClose, tz: timezone, session: fits ? session : null, fine: true };
      }
      if (range === "1d" || range === "5d") return { status: "error" };
    }
    if (hist.status !== "ok") return { status: hist.status };
    const pts = filterChart(hist.series.map(p => ({ ...p, d: p.date })), range);
    if (pts.length < 2) return { status: "error" };
    const before = range === "all" ? null : hist.series[hist.series.findIndex(p => p.date === pts[0].date) - 1];
    return { status: "ok", points: pts.map(p => ({ t: Date.parse(p.date), close: p.close })), before: before?.close ?? null, tz: "UTC", session: null, fine: false };
  }, [isFine, fine, key, hist, range]);

  const box = useRef(null);
  const [W, setW] = useState(0);
  useLayoutEffect(() => {
    const measure = () => setW(Math.round(box.current.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="td-chart">
      <div ref={box} className="sc-box">
        {view.status === "loading" ? <div className="sc-empty"><span className="spinner" /></div>
          : view.status !== "ok" ? <div className="sc-empty">No prices available for this range</div>
          : W > 0 && <Plot key={key} view={view} range={range} W={W} money={money} />}
      </div>
    </div>
  );
}

function Plot({ view, range, W, money }) {
  const { points, before, tz, session, fine } = view;
  const styleId = useChartStyle();
  const [hover, setHover] = useState(null);
  const H = W < 520 ? 230 : 300;
  const geo = useMemo(() => {
    const closes = points.map(p => p.close), day = range === "1d" && before != null;
    let lo = Math.min(...closes, ...(day ? [before] : [])), hi = Math.max(...closes, ...(day ? [before] : []));
    const pad = (hi - lo) * 0.06 || hi * 0.01 || 1;
    lo -= pad; hi += pad;
    const w = W - PAD.l - PAD.r, bottom = H - PAD.b;
    const Y = v => PAD.t + (bottom - PAD.t) * (1 - (v - lo) / (hi - lo));
    // One day runs along the clock, up to the close; longer ranges skip the nights and weekends
    const T = t => PAD.l + (w * (t - session.start)) / (session.end - session.start);
    const line = points.map((p, i) => [session ? T(p.t) : PAD.l + (w * i) / (points.length - 1), Y(p.close)]);
    // Nothing traded (the lunch break in Bangkok, a quiet stock): hold the last price instead of sloping to the next one
    const drawn = !session ? line : line.flatMap((p, i) => (i && points[i].t - points[i - 1].t > GAP ? [[p[0], line[i - 1][1]], p] : [p]));
    const max = Math.max(3, Math.floor(w / (range in INTRADAY && !session ? 62 : 46))); // "23 Dec" is wider than "Dec" or "10:00"
    const ticks = session ? sessionTicks(session, tz, max).map(k => ({ x: T(k.t), label: k.label }))
      : range === "1d" ? [0, points.length - 1].map(i => ({ x: line[i][0], label: zoned(points[i].t, tz).time }))
      : dateTicks(points, range, tz, max).map(k => ({ x: line[k.i][0], label: k.label }));
    return { line, drawn, ticks, prices: axisSteps(lo, hi, 5).filter(v => v >= lo && v <= hi).map(v => ({ v, y: Y(v) })), bottom, Y, day };
  }, [points, before, tz, session, range, W, H]);

  const base = before ?? points[0].close, change = points.at(-1).close / base - 1;
  const color = change >= 0 ? "var(--green)" : "var(--red)";
  const when = t => { const z = zoned(t, tz); return `${z.weekday} ${z.day} ${z.month} ${z.year}` + (fine ? ` · ${z.time}` : ""); };
  const onMove = e => {
    const r = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W;
    let i = 0;
    geo.line.forEach((p, k) => { if (Math.abs(p[0] - x) < Math.abs(geo.line[i][0] - x)) i = k; });
    setHover(i);
    const p = points[i];
    showTip(e, `<b>${when(p.t)}</b><br>Price: <b>${money(p.close)}</b><br>${fmtPct((p.close / base - 1) * 100)} ${range === "1d" ? "from the previous close" : "in this range"}`);
  };
  const leave = () => { setHover(null); hideTip(); };
  useEffect(() => hideTip, []);
  const at = hover == null ? null : geo.line[Math.min(hover, geo.line.length - 1)];
  const note = [fine ? INTRADAY[range] : "daily closes", fine && tz.split("/").pop().replaceAll("_", " ") + " time"].filter(Boolean).join(" · ");
  return (
    <>
      <div className="td-chart-chg sc-head">
        <span><span className={change >= 0 ? "pos" : "neg"}>{fmtPct(change * 100)}</span>
          <span className="muted"> {range === "1d" ? `on ${when(points.at(-1).t).split(" · ")[0]}` : "over this range"}</span></span>
        <span className="muted">{note}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="sc-svg" role="img" aria-label={`Price from ${when(points[0].t)} to ${when(points.at(-1).t)}`}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={leave} onPointerCancel={leave}>
        {geo.prices.map(({ v, y }) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} stroke={C.grid} />
            <text x={W - PAD.r + 8} y={y + 4} className="axis-text">{v.toLocaleString("en-US", { maximumFractionDigits: 2 })}</text>
          </g>
        ))}
        {geo.ticks.map(({ x, label }) => (
          <g key={x}>
            <line x1={x} x2={x} y1={PAD.t} y2={geo.bottom} stroke={C.grid} strokeOpacity=".6" />
            <text x={Math.max(18, x)} y={H - 7} textAnchor="middle" className="axis-text">{label}</text>
          </g>
        ))}
        {["back", "front"].map(part => (
          <SeriesShape key={part} part={part} styleId={styleId} pts={geo.drawn} y0={geo.bottom} color={color} width={2} />
        ))}
        {geo.day && <line x1={PAD.l} x2={W - PAD.r} y1={geo.Y(before)} y2={geo.Y(before)} stroke={C.axis} strokeDasharray="4 4" />}
        {at && <>
          <line x1={at[0]} x2={at[0]} y1={PAD.t} y2={geo.bottom} stroke={C.cursor} />
          <circle cx={at[0]} cy={at[1]} r="4.5" fill={color} stroke={C.dotStroke} strokeWidth="2" />
        </>}
      </svg>
      {geo.day && <div className="sc-key"><i />Previous close {money(before)}</div>}
    </>
  );
}
