import { useEffect, useMemo, useState } from "react";
import { fmtMoney } from "../lib/portfolio.js";
import { Icon, Hint } from "../components/common.jsx";
import {
  CASH_CURRENCIES, cashSym, fmtCash, oneValue, cashValue, scaleBalances, sharesTotal,
} from "../lib/wallet.js";

const toDraft = w => ({
  balances: Object.entries(w.balances || {}).map(([c, v]) => ({ c, v: String(v) })),
  shares: Object.fromEntries(Object.entries(w.shares || {}).map(([id, v]) => [id, String(v)])),
});
const fromDraft = d => ({
  balances: Object.fromEntries(d.balances.map(({ c, v }) => [c, Math.round((+v || 0) * 100) / 100])),
  shares: Object.fromEntries(Object.entries(d.shares).filter(([, v]) => +v > 0).map(([id, v]) => [id, Math.round(+v * 100) / 100])),
});

/**
 * The cash wallet: balances per currency (just the amounts, no history) and how much of it each
 * portfolio gets. A portfolio's cash = its % of every balance; the rest is unallocated.
 */
export default function CashPage({ wallet, portfolios, rates, cv, onSave }) {
  const [draft, setDraft] = useState(() => toDraft(wallet));
  const [status, setStatus] = useState(null); // null | "saving" | "saved" | error text
  useEffect(() => { setDraft(toDraft(wallet)); }, [wallet]);

  const clean = useMemo(() => fromDraft(draft), [draft]);
  const dirty = JSON.stringify(clean) !== JSON.stringify(fromDraft(toDraft(wallet)));
  const money = v => fmtMoney(v, cv.base);
  const total = cashValue(clean.balances, rates, cv);
  const allocated = sharesTotal(clean.shares);
  const over = allocated > 100.0001;
  const unused = CASH_CURRENCIES.filter(x => !draft.balances.some(b => b.c === x.code));
  const missingRate = draft.balances.filter(b => rates[b.c] == null).map(b => b.c);

  const setBal = (i, patch) => setDraft(d => ({ ...d, balances: d.balances.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));
  const addCcy = c => c && setDraft(d => ({ ...d, balances: [...d.balances, { c, v: "" }] }));
  const delBal = i => setDraft(d => ({ ...d, balances: d.balances.filter((_, j) => j !== i) }));
  const setShare = (id, v) => setDraft(d => ({ ...d, shares: { ...d.shares, [id]: v } }));
  const giveRest = id => setShare(id, String(Math.max(0, Math.round((100 - allocated + (+draft.shares[id] || 0)) * 100) / 100)));

  const save = async () => {
    setStatus("saving");
    try { await onSave(clean); setStatus("saved"); setTimeout(() => setStatus(s => (s === "saved" ? null : s)), 1800); }
    catch (e) { setStatus("Could not save: " + e.message); }
  };

  return (
    <>
      <section>
        <h2>Balances</h2>
        <div className="panel">
          <table className="cash-table">
            <thead><tr><th className="left">Currency</th><th>Amount</th><th>Rate (THB)</th><th>Value ({cv.base})</th><th /></tr></thead>
            <tbody>
              {draft.balances.map((b, i) => (
                <tr key={b.c}>
                  <td className="left"><b>{b.c}</b> <span className="ir-muted">{CASH_CURRENCIES.find(x => x.code === b.c)?.name}</span></td>
                  <td>
                    <span className="cash-amount"><span>{cashSym(b.c)}</span>
                      <input type="number" step="any" min="0" value={b.v} placeholder="0" onChange={e => setBal(i, { v: e.target.value })} />
                    </span>
                  </td>
                  <td className="ir-muted">{b.c === "THB" ? "–" : rates[b.c] != null ? rates[b.c].toLocaleString("en-US", { maximumFractionDigits: 4 }) : "…"}</td>
                  <td>{rates[b.c] != null ? money(oneValue(b.c, b.v, rates, cv)) : "–"}</td>
                  <td><button className="tx-del" title={`Remove ${b.c}`} onClick={() => delBal(i)}><Icon.del /></button></td>
                </tr>
              ))}
              {!draft.balances.length && <tr><td colSpan={5} className="empty">No cash yet — add a currency below</td></tr>}
            </tbody>
            <tfoot>
              <tr>
                <td className="left">
                  {unused.length > 0 && (
                    <select className="cash-add" value="" onChange={e => addCcy(e.target.value)}>
                      <option value="">＋ Add currency…</option>
                      {unused.map(x => <option key={x.code} value={x.code}>{x.code} — {x.name}</option>)}
                    </select>
                  )}
                </td>
                <td colSpan={2} className="ir-muted">Total</td>
                <td><b>{money(total)}</b></td><td />
              </tr>
            </tfoot>
          </table>
          {missingRate.length > 0 && <Hint>No exchange rate yet for {missingRate.join(", ")} — counted as 0 until it loads.</Hint>}
        </div>
      </section>

      <section>
        <h2>Share of the cash in each portfolio</h2>
        <div className="panel">
          <table className="cash-table">
            <thead><tr><th className="left">Portfolio</th><th>Share</th><th>Cash ({cv.base})</th><th className="left">Holds</th></tr></thead>
            <tbody>
              {portfolios.map(p => {
                const pct = draft.shares[p.id] ?? "";
                const slice = scaleBalances(clean.balances, pct);
                return (
                  <tr key={p.id}>
                    <td className="left"><b>{p.name}</b></td>
                    <td>
                      <span className="cash-amount">
                        <input type="number" step="any" min="0" max="100" value={pct} placeholder="0"
                          className={over ? "input-warn" : ""} onChange={e => setShare(p.id, e.target.value)} /><span>%</span>
                      </span>
                      {allocated < 99.995 && <button type="button" className="sell-all" onClick={() => giveRest(p.id)}
                        title="Give this portfolio everything not yet allocated">+ rest</button>}
                    </td>
                    <td>{money(total * (+pct || 0) / 100)}</td>
                    <td className="left ir-muted cash-holds">
                      {+pct > 0 ? Object.entries(slice).filter(([, v]) => v > 0).map(([c, v]) => fmtCash(v, c)).join(" · ") || "–" : "–"}
                    </td>
                  </tr>
                );
              })}
              <tr className="cash-unalloc">
                <td className="left">Unallocated</td>
                <td className={over ? "ir-warn" : ""}>{(100 - allocated).toFixed(2)}%</td>
                <td>{money(total * Math.max(0, 100 - allocated) / 100)}</td>
                <td className="left ir-muted">kept in the wallet, not in any portfolio</td>
              </tr>
            </tbody>
          </table>
          {over && <Hint><b className="ir-warn">The shares add up to {allocated.toFixed(2)}% — bring them down to 100% or less to save.</b></Hint>}
          <Hint>Each portfolio's cash is its share of every currency here; it shows on its Holdings page (and in the
            allocation pies and the simulator). <b>Main</b> shows the whole wallet, unallocated cash included.</Hint>
        </div>
      </section>

      <div className="tx-form-actions cash-actions">
        <button type="button" className="btn-primary" disabled={!dirty || over || status === "saving"} onClick={save}>
          {status === "saving" ? "Saving…" : status === "saved" && !dirty ? "Saved ✓" : "Save"}
        </button>
        {dirty && <button type="button" className="btn-secondary" onClick={() => setDraft(toDraft(wallet))}>Discard changes</button>}
        {status && status !== "saving" && status !== "saved" && <span className="ir-warn">{status}</span>}
      </div>
    </>
  );
}
