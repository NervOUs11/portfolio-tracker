// ---------- Goal planning math (pure) ----------
// A goal: { id, name, target, currency, date: "YYYY-MM", monthly, ret (% / yr), includeCash }
// Contributions go in at the end of each month; returns compound monthly at (1 + ret)^(1/12) − 1.

export const MAX_MONTHS = 100 * 12;

export const newGoal = currency => {
  const d = new Date();
  return {
    id: "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: "New goal", target: currency === "THB" ? 1000000 : 100000, currency,
    date: `${d.getFullYear() + 10}-${String(d.getMonth() + 1).padStart(2, "0")}`,
    monthly: 0, ret: 7, includeCash: true,
  };
};

const monthlyRate = annualPct => Math.pow(1 + (annualPct || 0) / 100, 1 / 12) - 1;

/** Whole months from this month to "YYYY-MM" (0 = this month, negative = past). */
export function monthsUntil(ym, now = new Date()) {
  const m = /^(\d{4})-(\d{2})$/.exec(ym || "");
  if (!m) return null;
  return (+m[1] - now.getFullYear()) * 12 + (+m[2] - 1 - now.getMonth());
}

/** "YYYY-MM" of the month n months from now. */
export function monthLabel(n, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth() + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Value after n months. */
export function futureValue(pv, monthly, annualPct, n) {
  const i = monthlyRate(annualPct);
  if (n <= 0) return pv;
  const g = Math.pow(1 + i, n);
  return pv * g + (Math.abs(i) < 1e-12 ? monthly * n : monthly * (g - 1) / i);
}

/** Month-by-month path: [{ m, v }] for m = 0..n. */
export function projectPath(pv, monthly, annualPct, n) {
  const i = monthlyRate(annualPct);
  const out = [{ m: 0, v: pv }];
  let v = pv;
  for (let m = 1; m <= n; m++) { v = v * (1 + i) + monthly; out.push({ m, v }); }
  return out;
}

/** Monthly contribution that reaches the target in n months (0 when growth alone gets there). */
export function requiredMonthly(pv, target, annualPct, n) {
  if (n <= 0) return null;
  const i = monthlyRate(annualPct);
  const g = Math.pow(1 + i, n);
  const gap = target - pv * g;
  if (gap <= 0) return 0;
  return Math.abs(i) < 1e-12 ? gap / n : gap * i / (g - 1);
}

/** Months until the target is reached at this pace; 0 if already there, null if never (within 100 years). */
export function monthsToReach(pv, monthly, annualPct, target) {
  if (pv >= target) return 0;
  const i = monthlyRate(annualPct);
  let v = pv;
  for (let m = 1; m <= MAX_MONTHS; m++) {
    v = v * (1 + i) + monthly;
    if (v >= target) return m;
  }
  return null;
}

/** Annual return (%) needed to reach the target in n months with this contribution; null if > 100%. */
export function requiredReturn(pv, monthly, target, n) {
  if (n <= 0) return null;
  if (pv + monthly * n >= target) {
    // even 0% gets there: look for the (possibly negative) rate that lands exactly on it
    if (futureValue(pv, monthly, -99, n) >= target) return -99;
  }
  let lo = -99, hi = 100;
  if (futureValue(pv, monthly, hi, n) < target) return null;
  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2;
    if (futureValue(pv, monthly, mid, n) >= target) hi = mid; else lo = mid;
  }
  return hi;
}

export const fmtMonths = n => {
  if (n == null) return "100+ years";
  if (n <= 0) return "reached";
  const y = Math.floor(n / 12), m = n % 12;
  return [y && `${y} yr`, m && `${m} mo`].filter(Boolean).join(" ");
};
