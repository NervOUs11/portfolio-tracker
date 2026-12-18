// ---------- Target % editor: keep the total at 100 while one row is edited (pure) ----------
const r1 = v => Math.round(v * 10) / 10;

/**
 * `values` ({ name: "string %" }) after `name` was typed or unlocked: locked rows keep their number, the
 * other rows share what is left in the proportions of `weights` ({ name: number }). Rows with no weight
 * stay empty. `locked` is in the order the rows were locked: when nothing else can move, the oldest lock
 * (never `name`) is released. → { values, locked }
 */
export function balanceTargets(values, weights, locked, name) {
  const names = Object.keys(values);
  let keep = locked.filter(n => n in values);
  const free = () => names.filter(n => n !== name && !keep.includes(n) && weights[n] > 0);
  // `name` itself moves too when it was just unlocked
  const self = () => (!keep.includes(name) && weights[name] > 0 ? [name] : []);
  while (!free().length && !self().length) {
    const oldest = keep.find(n => n !== name);
    if (!oldest) return { values, locked: keep };
    keep = keep.filter(n => n !== oldest);
    if (!(weights[oldest] > 0)) weights = { ...weights, [oldest]: 1 };
  }
  const move = [...free(), ...self()];
  const rest = Math.max(0, 100 - keep.reduce((s, n) => s + (+values[n] || 0), 0));
  const sumW = move.reduce((s, n) => s + weights[n], 0);
  const share = Object.fromEntries(move.map(n => [n, r1(rest * weights[n] / sumW)]));
  // Rounding difference goes to the largest share, so the total is exact
  const big = move.reduce((a, n) => (share[n] > share[a] ? n : a));
  share[big] = r1(share[big] + rest - move.reduce((s, n) => s + share[n], 0));
  const next = { ...values };
  for (const n of names) if (!keep.includes(n)) next[n] = share[n] > 0 ? String(share[n]) : "";
  return { values: next, locked: keep };
}
