// Slices of a donut in each chart style (lib/chartStyle.js), in a 42×42 box. The slices stay inside r = 18.9
// and the target ring is drawn around them.
//   r: radius of the stroke's centre line · w: stroke width · hi: width of the highlighted slice
//   gap: % left empty between slices · round: rounded ends
const RINGS = {
  classic: { r: 15.9155, w: 3.6, hi: 4.8 },
  thin: { r: 16.6, w: 1.5, hi: 3 },
  bold: { r: 15.6, w: 5.6, hi: 6.4 },
  rounded: { r: 16, w: 2.8, hi: 3.8, gap: 0.8, round: true },
};

// The thin ring of target shares around it
const TARGET_RINGS = {
  classic: { r: 19.4, w: 0.9, gap: 0.4 },
  thin: { r: 18.9, w: 0.4, gap: 0.4 },
  bold: { r: 19.9, w: 1.7, gap: 0.4 },
  rounded: { r: 19.4, w: 0.9, gap: 0.8, round: true },
};

// Pixel: a ring's squares in clockwise order from 12 o'clock; each slice takes its share of them
function ringCells(size, from, to) {
  const out = [], n = Math.ceil(21 / size);
  for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
    const x = (i + 0.5) * size, y = (j + 0.5) * size, r = Math.hypot(x, y);
    if (r > from && r < to) out.push({ x: 21 + i * size, y: 21 + j * size, a: (Math.atan2(x, -y) + 2 * Math.PI) % (2 * Math.PI) });
  }
  return { size, cells: out.sort((p, q) => p.a - q.a) };
}
const SLICE_CELLS = ringCells(1.2, 13.2, 18.2), TARGET_CELLS = ringCells(0.6, 19.3, 20.4);
function cellPath({ size, cells }, s) {
  const at = pct => Math.round(pct / 100 * cells.length), side = (size * 0.88).toFixed(2);
  return cells.slice(at(25 - s.offset), at(25 - s.offset + s.pct))
    .map(c => `M${c.x.toFixed(2)} ${c.y.toFixed(2)}h${side}v${side}h-${side}z`).join("");
}

/** Dash of one slice on a ring, with the ring's gap and round ends. */
function dashOf(st, s, alone) {
  const gap = alone ? 0 : Math.min(st.gap || 0, s.pct * 0.4);
  // Round ends stick out by half the width on each side; a slice too small for them stays square
  const cap = st.round && !alone ? st.w / (2 * Math.PI * st.r) * 100 : 0;
  const round = cap > 0 && s.pct > cap + gap + 0.4;
  const len = s.pct - gap - (round ? cap : 0);
  return { strokeDasharray: `${len} ${100 - len}`, strokeDashoffset: s.offset - (s.pct - len) / 2, strokeLinecap: round ? "round" : "butt" };
}

/** items: same shape as the slices, pct = target share */
export function TargetRing({ styleId, items }) {
  const st = TARGET_RINGS[styleId] || TARGET_RINGS.classic;
  return items.map(t => (styleId === "pixel"
    ? <path key={t.name} className="tring" d={cellPath(TARGET_CELLS, t)} fill={t.color} />
    : <circle key={t.name} className="tring" cx="21" cy="21" r={st.r} fill="none" stroke={t.color} pathLength="100"
        {...dashOf(st, t, items.length === 1)} style={{ "--sw": st.w }} />));
}

/** slices: [{ name, pct, offset, color }], offset = dash offset of the slice's start (25 = 12 o'clock) */
export default function PieSlices({ styleId, slices, hi, onHover }) {
  const cls = s => "slice" + (hi && hi !== s.name ? " dim" : "") + (hi === s.name ? " hi" : "");
  const enter = s => onHover && (() => onHover(s.name));
  if (styleId === "pixel") return slices.map(s =>
    <path key={s.name} className={cls(s)} d={cellPath(SLICE_CELLS, s)} fill={s.color} onMouseEnter={enter(s)} />);
  const st = RINGS[styleId] || RINGS.classic;
  return slices.map(s => (
    <circle key={s.name} className={cls(s)} cx="21" cy="21" r={st.r} fill="none" stroke={s.color} pathLength="100"
      {...dashOf(st, s, slices.length === 1)} style={{ "--sw": st.w, "--sw-hi": st.hi }} onMouseEnter={enter(s)} />
  ));
}
