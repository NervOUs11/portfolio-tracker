import { useEffect, useMemo, useState } from "react";
import { fmtMoney } from "../lib/portfolio.js";
import { Icon, Hint } from "../components/common.jsx";
import {
  CASH_CURRENCIES, cashSym, fmtCash, oneValue, cashValue, scaleBalances, sharesTotal,
} from "../lib/wallet.js";
import Select from "../components/Select.jsx";

const toDraft = w => ({
  balances: Object.entries(w.balances || {}).map(([c, v]) => ({ c, v: String(v) })),
  shares: Object.fromEntries(Object.entries(w.shares || {}).map(([id, sh]) =>
    [id, Object.fromEntries(Object.entries(sh).map(([c, v]) => [c, String(v)]))])),
});
const fromDraft = d => ({
  balances: Object.fromEntries(d.balances.map(({ c, v }) => [c, Math.round((+v || 0) * 100) / 100])),
  // Only currencies still in the wallet, in its order; portfolios given nothing are left out
  shares: Object.fromEntries(Object.entries(d.shares).map(([id, sh]) =>
    [id, Object.fromEntries(d.balances.filter(({ c }) => +sh[c] > 0).map(({ c }) => [c, Math.round(+sh[c] * 100) / 100]))])
    .filter(([, sh]) => Object.keys(sh).length)),
});

/**
 * The cash wallet: balances per currency (just the amounts, no history) and how much of each currency
 * every portfolio gets. A portfolio's cash = its % of each balance; the rest is unallocated.
 */
export default function CashPage({ wallet, portfolios, rates, cv, onSave }) {
  const [draft, setDraft] = useState(() => toDraft(wallet));
  const [status, setStatus] = useState(null); // null | "saving" | "saved" | error text
  useEffect(() => { setDraft(toDraft(wallet)); }, [wallet]);

  const clean = useMemo(() => fromDraft(draft), [draft]);
  const dirty = JSON.stringify(clean) !== JSON.stringify(fromDraft(toDraft(wallet)));
  const money = v => fmtMoney(v, cv.base);
  const total = cashValue(clean.balances, rates, cv);
  const ccys = draft.balances.map(b => b.c);
  const allocated = Object.fromEntries(ccys.map(c => [c, sharesTotal(clean.shares, c)]));
  const over = ccys.filter(c => allocated[c] > 100.0001);
  const unallocated = Object.fromEntries(ccys.map(c => [c, clean.balances[c] * Math.max(0, 100 - allocated[c]) / 100]));
  const unused = CASH_CURRENCIES.filter(x => !draft.balances.some(b => b.c === x.code));
  const missingRate = draft.balances.filter(b => rates[b.c] == null).map(b => b.c);

  const setBal = (i, patch) => setDraft(d => ({ ...d, balances: d.balances.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));
  const addCcy = c => c && setDraft(d => ({ ...d, balances: [...d.balances, { c, v: "" }] }));
  // Removing a currency also takes back the shares of it
  const delBal = i => setDraft(d => ({
    balances: d.balances.filter((_, j) => j !== i),
    shares: Object.fromEntries(Object.entries(d.shares).map(([id, { [d.balances[i].c]: _, ...sh }]) => [id, sh])),
  }));
  const setShare = (id, c, v) => setDraft(d => ({ ...d, shares: { ...d.shares, [id]: { ...d.shares[id], [c]: v } } }));
  const giveRest = (id, c) => setShare(id, c, String(Math.max(0, Math.round((100 - allocated[c] + (+draft.shares[id]?.[c] || 0)) * 100) / 100)));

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
          <div className="table-wrap"><table className="cash-table">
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
                    <Select className="cash-add" value="" placeholder="＋ Add currency…" onChange={addCcy}
                      options={unused.map(x => ({ value: x.code, label: `${x.code} — ${x.name}` }))} />
                  )}
                </td>
                <td colSpan={2} className="ir-muted">Total</td>
                <td><b>{money(total)}</b></td><td />
              </tr>
            </tfoot>
          </table></div>
          {missingRate.length > 0 && <Hint>No exchange rate yet for {missingRate.join(", ")} — counted as 0 until it loads.</Hint>}
        </div>
      </section>

      <section>
        <h2>Share of each currency in each portfolio</h2>
        <div className="panel">
          <div className="table-wrap"><table className="cash-table">
            <thead><tr><th className="left">Portfolio</th>{ccys.map(c => <th key={c}>{c}</th>)}<th>Cash ({cv.base})</th></tr></thead>
            <tbody>
              {portfolios.map(p => {
                const slice = scaleBalances(clean.balances, clean.shares[p.id]);
                return (
                  <tr key={p.id}>
                    <td className="left"><b>{p.name}</b></td>
                    {ccys.map(c => (
                      <td key={c}>
                        {allocated[c] < 99.995 && <button type="button" className="sell-all" onClick={() => giveRest(p.id, c)}
                          title={`Give this portfolio all the ${c} not yet allocated`}>+ rest</button>}
                        <span className="cash-amount cash-share">
                          <input type="number" step="any" min="0" max="100" value={draft.shares[p.id]?.[c] ?? ""} placeholder="0"
                            aria-label={`${p.name}: % of the ${c}`} className={over.includes(c) ? "input-warn" : ""}
                            onChange={e => setShare(p.id, c, e.target.value)} /><span>%</span>
                        </span>
                        <div className="cash-holds">{slice[c] > 0 ? fmtCash(slice[c], c) : "–"}</div>
                      </td>
                    ))}
                    <td>{money(cashValue(slice, rates, cv))}</td>
                  </tr>
                );
              })}
              <tr className="cash-unalloc">
                <td className="left">Unallocated<div className="cash-holds">kept in the wallet</div></td>
                {ccys.map(c => (
                  <td key={c} className={over.includes(c) ? "ir-warn" : ""}>{(100 - allocated[c]).toFixed(2)}%
                    <div className="cash-holds">{fmtCash(unallocated[c], c)}</div></td>
                ))}
                <td>{money(cashValue(unallocated, rates, cv))}</td>
              </tr>
            </tbody>
          </table></div>
          {over.length > 0 && <Hint><b className="ir-warn">{over.map(c => `${c} shares add up to ${allocated[c].toFixed(2)}%`).join(" · ")} — bring
            each currency down to 100% or less to save.</b></Hint>}
          <Hint>Set each currency on its own, e.g. all the USD to one portfolio and the THB split between two. A portfolio's cash shows on its Holdings page (and in the
            allocation pies and the simulator). <b>Main</b> shows the whole wallet, unallocated cash included.</Hint>
        </div>
      </section>

      <div className="tx-form-actions cash-actions">
        <button type="button" className="btn-primary" disabled={!dirty || over.length > 0 || status === "saving"} onClick={save}>
          {status === "saving" ? "Saving…" : status === "saved" && !dirty ? "Saved ✓" : "Save"}
        </button>
        {dirty && <button type="button" className="btn-secondary" onClick={() => setDraft(toDraft(wallet))}>Discard changes</button>}
        {status && status !== "saving" && status !== "saved" && <span className="ir-warn">{status}</span>}
      </div>
    </>
  );
}
