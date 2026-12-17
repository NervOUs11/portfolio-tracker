import { useId, useMemo } from "react";

// Lines, bands and bars in each chart style (lib/chartStyle.js). SeriesShape is the main line with its
// fill, SideLine any other line. Pixel draws one value per column: the closing value of that stretch.
// Tooltips always read every point.
//   main / side: line width factors · fill: opacity of the area at its strongest · bar: width factor
const LINES = {
  classic: { main: 1, side: 1, fill: 0.3, bar: 1 },
  thin: { main: 0.5, side: 0.6, fill: 0.1, bar: 0.4 },
  bold: { main: 1.8, side: 1.5, fill: 0.5, bar: 1.35 },
  rounded: { main: 1.5, side: 1.5, fill: 0.2, bar: 0.8, dots: true }, // dots: the other lines are round dots
};

const f1 = n => n.toFixed(1);
const f2 = n => n.toFixed(2);
const poly = pts => pts.map(([x, y]) => f1(x) + "," + f1(y)).join(" ");

/** Last value of every `size`-wide column: [left edge, y]; an empty column repeats the one before. */
function columns(pts, size) {
  const x0 = pts[0][0], n = Math.max(1, Math.ceil((pts[pts.length - 1][0] - x0) / size - 1e-6));
  const out = [];
  let i = 0, y = pts[0][1];
  for (let c = 0; c < n; c++) {
    const end = c === n - 1 ? Infinity : x0 + (c + 1) * size;
    while (i < pts.length && pts[i][0] < end) y = pts[i++][1];
    out.push([x0 + c * size, y]);
  }
  return out;
}

/**
 * Pixel art: the line as solid squares (`dash`: in pairs with gaps) and, with `fill`, blocks from the line to
 * the baseline y0 in three strengths, strongest next to the line. → { edge, bands: [near, middle, base] }
 */
function pixelPaths(pts, y0, size, { fill = false, dash = false } = {}) {
  const gap = size * 0.12, side = f2(size - gap);
  let edge = "", prev = null;
  const bands = ["", "", ""];
  const sq = (x, row) => `M${f1(x)} ${f1(y0 - (row + 1) * size)}h${side}v${side}h-${side}z`;
  columns(pts, size).forEach(([x, y], col) => {
    const row = Math.round((y0 - y) / size);
    const from = prev == null ? row : row > prev ? prev + 1 : row < prev ? prev - 1 : row;
    const lo = Math.min(from, row), hi = Math.max(from, row);
    for (let r = lo; r <= hi; r++) if (!dash || (((col + r) % 4) + 4) % 4 < 2) edge += sq(x, r);
    // From the edge to row 0, the baseline; nothing when the edge touches or crosses it
    const sign = lo > 0 ? 1 : -1, depth = !fill ? 0 : lo > 0 ? lo : hi < 0 ? -hi : 0;
    for (let k = 0; k < depth; k++) bands[k >= depth * 0.66 ? 0 : k >= depth * 0.33 ? 1 : 2] += sq(x, sign * k);
    prev = row;
  });
  return { edge, bands };
}
const BAND_OPACITY = [0.5, 0.32, 0.18];
const PIXEL = 5; // size of the main line's squares; the other lines use half of it, so overlaps stay readable

/**
 * pts: [[x, y]…] in SVG units · y0: the baseline the fill goes down (or up) to · part: "back" is the fill,
 * to draw under the other lines, "front" the line itself · scale: 1 for the big chart, less for small ones.
 * Classes: .chart-line is drawn in, .chart-area faded in by the chart's animation.
 */
export default function SeriesShape({ styleId, part, pts, y0, color, width = 2.5, scale = 1 }) {
  const id = "sh" + useId().replace(/[^a-z0-9]/gi, "");
  const pixels = useMemo(() => (styleId === "pixel" ? pixelPaths(pts, y0, PIXEL * scale, { fill: true }) : null), [styleId, pts, y0, scale]);
  if (pixels) return (
    <g className="chart-area">
      {part === "back"
        ? pixels.bands.map((d, i) => <path key={i} d={d} fill={color} fillOpacity={BAND_OPACITY[i]} />)
        : <path d={pixels.edge} fill={color} />}
    </g>
  );
  const st = LINES[styleId] || LINES.classic;
  if (part === "front") return (
    <polyline className="chart-line" points={poly(pts)} fill="none" stroke={color} strokeWidth={width * st.main}
      strokeLinejoin="round" strokeLinecap="round" />
  );
  // userSpaceOnUse: strongest at the point furthest from the baseline, gone at the baseline
  const far = pts.reduce((m, p) => (Math.abs(p[1] - y0) > Math.abs(m - y0) ? p[1] : m), y0);
  return (
    <g className="chart-area">
      <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={far} y2={far === y0 ? y0 + 1 : y0}>
        <stop offset="0%" stopColor={color} stopOpacity={st.fill} />
        <stop offset="100%" stopColor={color} stopOpacity={st.fill * 0.08} />
      </linearGradient></defs>
      <polygon points={`${f1(pts[0][0])},${f1(y0)} ${poly(pts)} ${f1(pts[pts.length - 1][0])},${f1(y0)}`} fill={`url(#${id})`} />
    </g>
  );
}

/** A line next to the main one (benchmark, net invested): no fill, thinner; smaller squares in pixel style. */
export function SideLine({ styleId, pts, y0, color, width = 1.5, dash }) {
  const d = useMemo(() => (styleId === "pixel" ? pixelPaths(pts, y0, PIXEL / 2, { dash: !!dash }).edge : null), [styleId, pts, y0, dash]);
  if (d != null) return <path className="chart-area" d={d} fill={color} />;
  const st = LINES[styleId] || LINES.classic, w = width * st.side;
  const dashes = !st.dots ? dash : dash ? `${w * 2} ${w * 2.6}` : `0.1 ${w * 2}`; // net invested stays dashed, benchmarks are dotted
  return (
    <polyline className={dashes ? "chart-dashed" : "chart-line"} points={poly(pts)} fill="none" stroke={color} strokeWidth={w}
      strokeDasharray={dashes} strokeLinejoin="round" strokeLinecap="round" />
  );
}

/** The area between two lines, e.g. the good and bad case of a projection. */
export function BandShape({ styleId, hi, lo, y0, color, className }) {
  const d = useMemo(() => {
    if (styleId !== "pixel") return null;
    const low = columns(lo, PIXEL);
    let out = "";
    columns(hi, PIXEL).forEach(([x, y], i) => {
      const top = Math.round((y0 - y) / PIXEL), side = f2(PIXEL * 0.88);
      for (let r = Math.max(0, Math.round((y0 - low[i][1]) / PIXEL)); r <= top; r++)
        out += `M${f1(x)} ${f1(y0 - (r + 1) * PIXEL)}h${side}v${side}h-${side}z`;
    });
    return out;
  }, [styleId, hi, lo, y0]);
  if (d != null) return <path className={className} d={d} fill={color} fillOpacity=".25" />;
  return <polygon className={className} points={poly(hi) + " " + poly([...lo].reverse())} fill={color}
    fillOpacity={(LINES[styleId] || LINES.classic).fill * 0.53} />;
}

/** One bar standing on y0, h tall, centred on cx; w is its classic width and slot the room it has. */
export function BarShape({ styleId, cx, y0, h, w, slot, color, ...rest }) {
  if (styleId === "pixel") {
    const n = Math.max(2, Math.round(w / 6)), size = w / n, side = f2(size * 0.88);
    let d = "";
    for (let r = 0; r < Math.max(1, Math.round(h / size)); r++)
      for (let c = 0; c < n; c++) d += `M${f2(cx - w / 2 + c * size)} ${f2(y0 - (r + 1) * size)}h${side}v${side}h-${side}z`;
    return <path d={d} fill={color} {...rest} />;
  }
  const bw = Math.min(w * (LINES[styleId] || LINES.classic).bar, slot * 0.92), bh = Math.max(1, h);
  return <rect x={cx - bw / 2} y={y0 - bh} width={bw} height={bh} rx={styleId === "rounded" ? bw / 2 : Math.min(5, bw / 4)} fill={color} {...rest} />;
}
