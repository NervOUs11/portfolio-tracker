// The vending machine of the Jihanki extra (components/VendingMachine.jsx): packs, labels and what is on the shelves. Pure.
import { holdingValue } from "./portfolio.js";

export const PER_PAGE = 12; // three shelves of four (styles.css)

// One pack per asset type and more to choose from in Customize pack, drawn in a 70 × 104 box; `labelY` is the middle of its label, `labelW` the width for text
export const PACKS = {
  stock: { shape: "M11 12Q11 6 16 5H54Q59 6 59 12V94Q59 101 53 103H17Q11 101 11 94Z", cap: "M16 5Q16 1 21 1H49Q54 1 54 5L58 10H12Z", capColor: "#A4A9B8",
    band: "M11 38H59V74H11Z", shine: "M17 12H23V96H17Z", shade: "M50 10H59V94Q59 101 53 103H50Z", labelY: 56, labelW: 44 },
  etf: { shape: "M27 10H43V22Q43 28 50 34Q55 39 55 46V96Q55 103 49 103H21Q15 103 15 96V46Q15 39 20 34Q27 28 27 22Z", cap: "M26 0H44V11H26Z", capColor: "#FFFFFF",
    band: "M15 48H55V80H15Z", shine: "M21 42H26V98H21Z", shade: "M47 32Q55 39 55 46V96Q55 103 49 103H47Z", labelY: 64, labelW: 37 },
  fund: { shape: "M10 26H60V103H10Z", cap: "M10 26L20 8V1H50V8L60 26Z", capColor: "#8FBF6A",
    band: "M10 44H60V80H10Z", shine: "M15 28H20V102H15Z", shade: "M50 26H60V103H50Z", labelY: 62, labelW: 46 },
  crypto: { shape: "M17 12Q17 6 21 5H49Q53 6 53 12V95Q53 101 48 103H22Q17 101 17 95Z", cap: "M21 5Q21 1 25 1H45Q49 1 49 5L52 10H18Z", capColor: "#A4A9B8",
    band: "M17 34H53V72H17Z", shine: "M22 12H27V97H22Z", shade: "M45 10H53V95Q53 101 48 103H45Z", labelY: 53, labelW: 33 },
  short: { shape: "M10 36Q10 30 15 29H55Q60 30 60 36V95Q60 101 54 103H16Q10 101 10 95Z", cap: "M15 29Q15 25 20 25H50Q55 25 55 29L59 34H11Z", capColor: "#A4A9B8",
    band: "M10 52H60V84H10Z", shine: "M16 36H22V97H16Z", shade: "M51 34H60V95Q60 101 54 103H51Z", labelY: 68, labelW: 46 },
  milk: { shape: "M22 9H48V24Q48 30 53 36Q58 41 58 48V96Q58 103 52 103H18Q12 103 12 96V48Q12 41 17 36Q22 30 22 24Z", cap: "M20 1H50V10H20Z", capColor: "#D9B23C",
    band: "M12 50H58V82H12Z", shine: "M18 46H23V98H18Z", shade: "M50 33Q58 41 58 48V96Q58 103 52 103H50Z", labelY: 66, labelW: 42 },
  ramune: { shape: "M28 10H42V20Q42 24 47 28Q50 31 46 35Q43 38 47 42Q54 47 54 56V96Q54 103 48 103H22Q16 103 16 96V56Q16 47 23 42Q27 38 24 35Q20 31 23 28Q28 24 28 20Z",
    cap: "M26 1H44V11H26Z", capColor: "#3E8FD8", band: "M16 58H54V88H16Z", shine: "M22 56H27V98H22ZM31 31a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z",
    shade: "M46 42Q54 47 54 56V96Q54 103 48 103H46Z", labelY: 73, labelW: 36 },
  cup: { shape: "M12 26H58L52 98Q51 103 46 103H24Q19 103 18 98Z", cap: "M9 18H61V27H9ZM38 18L43 0H48L43.5 18Z", capColor: "#B9BFCD",
    band: "M13.8 48H56.2L53.5 80H16.5Z", shine: "M19 30H24L27 98H22Z", shade: "M50 27H58L52 98Q51 103 46 103H45Z", labelY: 64, labelW: 36 },
  box: { shape: "M13 26H57V103H13Z", cap: "M13 26L17 18H57V26ZM42 18V6H54V2H38V18Z", capColor: "#B9BFCD",
    band: "M13 46H57V80H13Z", shine: "M18 28H23V102H18Z", shade: "M48 26H57V103H48Z", labelY: 63, labelW: 40 },
  pouch: { shape: "M15 30Q15 24 22 22H48Q55 24 55 30Q51 62 59 98Q59 103 54 103H16Q11 103 11 98Q19 62 15 30Z", cap: "M30 8H40V22H30ZM26 1H44V10H26Z", capColor: "#8E94A6",
    band: "M16.3 50Q16.5 64 14.3 80H55.7Q53.5 64 53.7 50Z", shine: "M21 26H26Q22 62 21 98H16Q23 62 21 26Z", shade: "M47 22H48Q55 24 55 30Q51 62 59 98Q59 103 54 103H50Q45 62 47 22Z", labelY: 65, labelW: 35 },
};
// [pack, label, text on the label]
export const PACK_COLORS = [
  ["#5A9E0C", "#F4FFE0", "#17320A"], ["#1597D8", "#FFFFFF", "#0B4C78"], ["#C2182B", "#FFFFFF", "#8D0F1D"], ["#E88A1A", "#FFFFFF", "#7A3C00"],
  ["#6A5BD0", "#E9E6FF", "#2F2580"], ["#C9CCD6", "#FFFFFF", "#17171C"], ["#3BA776", "#FFF8D6", "#0E4A32"], ["#17171C", "#FFB52E", "#17171C"],
  ["#8BD0EA", "#FFFFFF", "#0D4A78"], ["#F2F2F4", "#1F1F24", "#FFFFFF"], ["#D9518A", "#FFE9F2", "#7A1443"], ["#2F6B3A", "#E9F7D2", "#1D4325"],
];
/** Colours for every ticker → Map. Each has a favourite and takes the next free one, so none repeats until all are used. */
export function packColors(tickers) {
  const out = new Map(), used = new Array(PACK_COLORS.length).fill(0);
  for (const t of [...new Set(tickers)].sort()) {
    let at = 7;
    for (const ch of t) at = (at * 31 + ch.charCodeAt(0)) % 9973;
    const least = Math.min(...used);
    at %= PACK_COLORS.length;
    while (used[at] > least) at = (at + 1) % PACK_COLORS.length;
    used[at]++;
    out.set(t, PACK_COLORS[at]);
  }
  return out;
}
export const packOf = type => PACKS[type] || PACKS.stock;

// ---- A pack's own look: { can, label, ink: "#RRGGBB", text, pattern, shape }, all optional; what is missing stays as the machine makes it ----
export const SHAPES = [["stock", "Can"], ["crypto", "Slim can"], ["etf", "Bottle"], ["fund", "Carton"],
  ["short", "Short can"], ["milk", "Milk bottle"], ["ramune", "Ramune"], ["cup", "Cup"], ["box", "Juice box"], ["pouch", "Pouch"]];
/** Drawn on the pack in the label's colour, as one stroke. */
export const PATTERNS = {
  stripes: { name: "Stripes", width: 6, d: Array.from({ length: 11 }, (_, i) => `M${i * 16 - 104} 104l104 -104`).join("") },
  dots: { name: "Dots", width: 6, d: Array.from({ length: 10 }, (_, r) => Array.from({ length: 6 }, (_, c) => `M${c * 13 + (r % 2 ? 9 : 2)} ${r * 11 + 3}h0`).join("")).join("") },
  waves: { name: "Waves", width: 4, d: Array.from({ length: 9 }, (_, r) => `M-3 ${r * 13 + 4}q6 -8 12 0t12 0t12 0t12 0t12 0t12 0t12 0`).join("") },
  rays: { name: "Rays", width: 7, d: Array.from({ length: 12 }, (_, i) => `M35 56L${(35 + 90 * Math.cos(i * Math.PI / 6 + 0.26)).toFixed(1)} ${(56 + 90 * Math.sin(i * Math.PI / 6 + 0.26)).toFixed(1)}`).join("") },
};
export const TEXT_MAX = 16;
const HEX = /^#[0-9a-f]{6}$/i;

/** The valid part of one look, or null when nothing is left of it. */
export function cleanPack(v) {
  const out = {};
  for (const k of ["can", "label", "ink"]) if (HEX.test(v?.[k])) out[k] = v[k].toUpperCase();
  const text = typeof v?.text === "string" ? [...v.text.replace(/\s+/g, " ").trimStart()].slice(0, TEXT_MAX).join("") : "";
  if (text.trim()) out.text = text;
  if (Object.hasOwn(PATTERNS, v?.pattern ?? "")) out.pattern = v.pattern;
  if (Object.hasOwn(PACKS, v?.shape ?? "")) out.shape = v.shape;
  return Object.keys(out).length ? out : null;
}

/** { TICKER: look } with `changes` put in; null (or nothing valid) takes a ticker's look away. */
export function mergePacks(packs, changes) {
  const out = new Map(Object.entries(packs && typeof packs === "object" ? packs : {}));
  for (const [k, v] of Object.entries(changes && typeof changes === "object" ? changes : {})) {
    const t = k.trim().toUpperCase(), look = cleanPack(v);
    if (t && look) out.set(t, look); else out.delete(t);
  }
  return Object.fromEntries(out);
}

/** A ticker as up to three lines for a label `width` wide, and the font size that fits: KKP US500-UH-E → ["KKP", "US500-", "UH-E"] */
export function packLabel(ticker, width) {
  const t = String(ticker).trim();
  if (/\p{Extended_Pictographic}/u.test(t)) { // emoji: one line per word, never cut; without letters it may be larger
    const lines = t.split(" ").slice(0, 3), longest = Math.max(...lines.map(l => [...l].length));
    return { lines, size: Math.round(Math.min(/[\p{L}\p{N}]/u.test(t) ? 16 : 26, 31 / lines.length, width / (longest * 1.15)) * 10) / 10 };
  }
  const parts = t.match(/\.?[^-\s.]+-?|[-.]/gu) || [t]; // breaks after "-", before "." and at spaces
  let lines = [t];
  // the shortest line length that takes no more than three lines; a part longer than that is cut
  for (let max = Math.max(6, Math.min(8, Math.max(...parts.map(p => p.length)))); t.length > 7 && max < t.length; max++) {
    lines = [];
    for (const part of parts.flatMap(p => p.match(new RegExp(`.{1,${max}}`, "gu")))) {
      const last = lines.at(-1);
      if (last?.endsWith("-") && last.length + part.length <= max) lines[lines.length - 1] = last + part;
      else lines.push(part);
    }
    if (lines.length <= 3) break;
  }
  const longest = Math.max(...lines.map(l => l.length));
  return { lines, size: Math.round(Math.min(16, 31 / lines.length, width / (longest * 0.86)) * 10) / 10 };
}

/** Return on cost in %, or null without a price or a cost. */
export const returnPct = p => (p.hasCur && p.cost ? (p.curValue - p.cost) / p.cost * 100 : null);

export const SORTS = [["value", "Value"], ["return", "P/L %"], ["name", "A–Z"]];
const KEY = { value: holdingValue, return: returnPct };

/** The holdings of one asset type ("all" for every one), in the chosen order; those without the figure come last. */
export function stock(holdings, type, sort) {
  const list = holdings.filter(p => type === "all" || (p.assetType || "stock") === type);
  const get = KEY[sort];
  if (!get) return list.sort((a, b) => a.ticker.localeCompare(b.ticker));
  return list.sort((a, b) => (get(b) ?? -Infinity) - (get(a) ?? -Infinity) || 0);
}

/** One page of the machine: always PER_PAGE slots, null for an empty one. A page past the end shows the last one. */
export function machinePage(list, page) {
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE)), at = Math.min(Math.max(0, page), pages - 1);
  return { slots: Array.from({ length: PER_PAGE }, (_, i) => list[at * PER_PAGE + i] || null), page: at, pages };
}

// ---- The fridge (components/Fridge.jsx): shares as whole packs ----
/** Percentages as whole numbers that add up to their rounded sum: the largest remainders are rounded up. */
export function wholeShares(pcts) {
  const out = pcts.map(Math.floor), sum = Math.round(pcts.reduce((a, b) => a + b, 0));
  const order = pcts.map((p, i) => [p - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let left = sum - out.reduce((a, b) => a + b, 0), k = 0; left > 0 && k < order.length; left--, k++) out[order[k][1]]++;
  return out;
}

/**
 * What is in the fridge, 1 pack = 1%. slices: [{ name, pct }]. Without targets everything is on the shelves; with them the
 * shelves hold the targets (ghost: still to buy) and the door what is above its target or has none.
 */
export function fridgeStock(slices, targets) {
  const have = new Map(), n = wholeShares(slices.map(s => s.pct));
  slices.forEach((s, i) => have.set(s.name, n[i]));
  const wanted = Object.entries(targets || {}).filter(([, v]) => v > 0);
  if (!wanted.length) return { shelf: slices.flatMap((s, i) => Array.from({ length: n[i] }, () => ({ name: s.name, ghost: false }))), door: [] };
  const places = wholeShares(wanted.map(([, v]) => v)), want = new Map(wanted.map(([k], i) => [k, places[i]]));
  const names = [...new Set([...have.keys(), ...want.keys()])];
  return {
    shelf: names.flatMap(k => Array.from({ length: want.get(k) || 0 }, (_, i) => ({ name: k, ghost: i >= (have.get(k) || 0) }))).slice(0, 100),
    door: names.flatMap(k => Array(Math.max(0, (have.get(k) || 0) - (want.get(k) || 0))).fill(k)),
  };
}
