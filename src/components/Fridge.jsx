import { useLayoutEffect, useRef, useState } from "react";
import { fridgeStock } from "../lib/vending.js";
import { CountUp } from "./common.jsx";
import { PackArt } from "./VendingMachine.jsx";

// Two builds, both as tall as the donut they stand in for (240): the wide one with its door open, the narrow one with a drawer
const WIDE = { w: 840, cols: 25, rows: 4, x: 14, y: 26, pitch: 26.4, row: 51, scale: 0.345, door: { x: 703, y: 77, cols: 5, rows: 3 } };
const NARROW = { w: 330, cols: 20, rows: 5, x: 8, y: 23, pitch: 15.7, row: 35.5, scale: 0.2, door: { x: 8, y: 200.5, cols: 20, rows: 1 } };
const TAG = 13;
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** Name tags on the shelf edge: one per name, under its longest run of packs, where the name fits. */
function tagsOf(names, at, pitch) {
  const best = new Map();
  for (let i = 0; i < names.length;) {
    let n = 1;
    while (i + n < names.length && names[i + n] === names[i] && at(i + n)[1] === at(i)[1]) n++;
    if (n > (best.get(names[i])?.n || 0)) best.set(names[i], { n, i });
    i += n;
  }
  return [...best].flatMap(([name, { n, i }]) => {
    const w = name.length * 6.6 + 6;
    return w <= n * pitch ? [{ name, w, x: at(i)[0] + n * pitch / 2, y: at(i)[1] }] : [];
  });
}

/**
 * The allocation as a fridge (Jihanki): 100 packs, each 1% of the total. With targets the shelves have a place for every
 * percent of them: dashed ones are still to buy, and what is above its target (or has none) is in the door.
 * slices: [{ name, value, pct }] largest first · targets: { name: % } or null · packOf: name → { type, colors, look, label }
 */
export default function Fridge({ id, slices, targets, packOf, hi, onHover, total, format }) {
  const box = useRef(null), [width, setWidth] = useState(0);
  useLayoutEffect(() => { // before the first paint, so the packs are there for their entrance animation
    setWidth(box.current.clientWidth);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const wide = width >= 760, g = wide ? WIDE : NARROW, d = g.door;
  const { shelf, door } = fridgeStock(slices, targets), room = d.cols * d.rows, more = door.length - room;
  const spot = (o, cols) => i => [o.x + (i % cols) * g.pitch, o.y + Math.floor(i / cols) * g.row];
  const onShelf = spot(g, g.cols), inDoor = spot(d, d.cols), inside = door.slice(0, room);
  const names = [...new Set([...shelf.map(s => s.name), ...inside])], packH = g.row - TAG;
  const sym = name => `${id}-p${names.indexOf(name)}`, s = slices.find(x => x.name === hi);
  const use = (name, [x, y], key, ghost) => (
    <use key={key} className="fr-pack" href={`#${sym(name)}${ghost ? "g" : ""}`} x={x + (g.pitch - 70 * g.scale) / 2} y={y + packH - 104 * g.scale} width={70 * g.scale} height={104 * g.scale} />
  );
  const tag = (t, key) => (
    <g key={key} className={hi && hi !== t.name ? "dim" : undefined}><rect x={t.x - t.w / 2} y={t.y + packH} width={t.w} height={TAG} fill="#fff" />
      <text x={t.x} y={t.y + packH + 10} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#17171C">{t.name}</text></g>
  );
  const board = (x, y, w, key) => <rect key={key} x={x} y={y + packH} width={w} height={TAG} fill="#B7C9D1" />;
  const bodyW = wide ? 688 : 328, inW = g.cols * g.pitch;
  const amount = s ? format(s.value) : <CountUp value={total} format={format} as="tspan" />;
  const label = s ? `${cut(s.name, 16)} · ${s.pct.toFixed(1)}%` : "TOTAL";
  return (
    <div className="fridge" ref={box}>
      {width > 0 && (
        <svg id={id} className="fridge-svg" viewBox={`0 0 ${g.w} 240`} role="img" onMouseLeave={() => onHover(null)}
          aria-label={"Fridge of 100 packs, 1% each: " + slices.map(x => `${x.name} ${x.pct.toFixed(1)}%${targets?.[x.name] ? ` (target ${targets[x.name]}%)` : ""}`).join(", ")}>
          <defs>
            {names.map(n => {
              const p = packOf(n);
              return [<symbol key={n} id={sym(n)} viewBox="0 0 70 104"><PackArt {...p} /></symbol>, <symbol key={n + "g"} id={sym(n) + "g"} viewBox="0 0 70 104"><PackArt {...p} ghost /></symbol>];
            })}
          </defs>
          <path d={`M14 236h30v4h-30zM${bodyW - 44} 236h30v4h-30z`} fill="#2B2D3A" />
          <rect x="1" y="1" width={bodyW} height="236" rx={wide ? 14 : 11} fill="#5FAE9F" /><rect x="1" y="1" width={bodyW - 5} height="236" rx={wide ? 14 : 11} fill="#8CCFC0" />
          <rect x={g.x - 5} y={g.y - 4} width={inW + 10} height={g.rows * g.row + 6} rx="5" fill="#F3F8FA" />
          <text x={g.x} y="16" fontSize="13" fill="#0E4A32" fontFamily="'Dela Gothic One', sans-serif">自販株 冷蔵庫</text>
          {wide ? <text x={g.x + inW} y="16" textAnchor="end" fontSize="11" fontWeight="600" fill="#0E4A32">1 pack = 1%</text>
            : <text x={g.x + inW} y="16" textAnchor="end" fontSize="11.5" fontWeight="700" fill="#0E4A32">{s ? `${label}` : amount}</text>}
          {Array.from({ length: g.rows }, (_, r) => board(g.x - 5, g.y + r * g.row, inW + 10, r))}
          {wide ? <>
            <rect x="691" y="1" width="7" height="236" fill="#4A9789" /><rect x="696" y="1" width="143" height="236" rx="12" fill="#8CCFC0" /><rect x="700" y="7" width="135" height="224" rx="7" fill="#E3EDF0" />
            <rect x="708" y="14" width="119" height="48" fill="#FFF3B0" /><circle cx="767.5" cy="14" r="4.5" fill="#D92B22" />
            <text x="767.5" y="37" textAnchor="middle" fontSize="16" fontWeight="700" fill="#17171C">{amount}</text>
            <text x="767.5" y="53" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#5C4500">{label}</text>
          </> : <rect x={d.x - 5} y={d.y + 3} width={inW + 10} height={32} rx="5" fill="#5FAE9F" />}
          {names.map(n => (
            <g key={n} className={hi && hi !== n ? "dim" : undefined} onMouseEnter={() => onHover(n)}>
              {shelf.map((x, i) => x.name === n && use(n, onShelf(i), i, x.ghost))}
              {inside.map((x, i) => x === n && use(n, inDoor(i), "d" + i))}
            </g>
          ))}
          {wide && Array.from({ length: d.rows }, (_, r) => board(d.x - 1, d.y + r * g.row, 133, r))}
          {tagsOf(shelf.map(x => x.name), onShelf, g.pitch).map(t => tag(t, t.name))}
          {wide && tagsOf(inside, inDoor, g.pitch).map(t => tag(t, "d" + t.name))}
          {more > 0 && <text x={wide ? 832 : g.x + inW} y={wide ? 228 : 234} textAnchor="end" fontSize="10.5" fontWeight="700" fill={wide ? "#17171C" : "#fff"}>+{more}</text>}
        </svg>
      )}
    </div>
  );
}
