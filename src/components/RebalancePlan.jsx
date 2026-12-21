import { useMemo, useState } from "react";
import { fmtMoney, fmtSh, fmtSigned, holdingValue, loadPref, savePref } from "../lib/portfolio.js";
import { assetLabel, ccySym } from "../lib/assets.js";
import { planRebalance } from "../lib/rebalance.js";
import { REBALANCE_MODES, useRebalanceMode } from "../lib/rebalanceMode.js";
import { Card, Hint, SectionHead } from "./common.jsx";

const KINDS = [["ticker", "By ticker", "CASH"], ["type", "By asset type", "Cash"]];
const pct = v => v.toFixed(1) + "%";

/** Simulate → Rebalance: what to trade to move towards the targets set on Holdings → Allocation. */
export default function RebalancePlan({ holdings, cashBase, base, targets = {}, onOpenTargets }) {
  const money = v => fmtMoney(v, base);
  const [opt, setOptState] = useState(() => ({ kind: "ticker", useCash: false, fee: "0", ...loadPref("rebalance", {}) }));
  const setOpt = patch => setOptState(o => { const next = { ...o, ...patch }; savePref("rebalance", next); return next; });
  const [mode, setMode] = useRebalanceMode();
  const [add, setAdd] = useState("");
  const [raise, setRaise] = useState("");
  const selling = mode === "sell", raising = selling && +raise > 0;

  const hasT = k => Object.values(targets[k] || {}).some(v => v > 0);
  // Fall back to the view that has targets
  const kind = hasT(opt.kind) ? opt.kind : KINDS.map(k => k[0]).find(hasT) || opt.kind;
  const cashName = KINDS.find(k => k[0] === kind)[2];
  const tgt = targets[kind] || {};
  const cashTarget = tgt[cashName] > 0 && !raising;

  const R = useMemo(() => planRebalance({
    items: holdings.map(p => ({ name: kind === "type" ? assetLabel(p.assetType) : p.ticker, value: holdingValue(p) })),
    targets: tgt, cashName, newMoney: add, cash: cashBase, useCash: opt.useCash, mode, raise, feePct: opt.fee,
  }), [holdings, cashBase, kind, tgt, cashName, add, raise, opt, mode]);

  const unitsOf = r => {
    const h = kind === "ticker" && holdings.find(p => p.ticker === r.name);
    return h?.livePriceBase > 0 ? `${fmtSh(Math.abs(r.trade) / h.livePriceBase, h.assetType)} units` : null;
  };
  const nothing = !R.empty && !R.totBuy && !R.totSell;

  return (
    <>
      <section>
        <SectionHead title="Rebalance to your targets" sub={`amounts in ${base}`} infoTitle="แผนปรับพอร์ตคิดยังไง?" info={<>
          <p>ใช้เป้าที่ตั้งไว้ใน <b>Holdings → Allocation → Set targets</b> แล้วคำนวณว่าต้องซื้อ/ขายตัวไหนเท่าไร</p>
          <p><b>Buy only</b> — ไม่ขายอะไรเลย เงินลงที่ตัวซึ่งต่ำกว่าเป้ามากที่สุดก่อน ถ้าเงินไม่พอให้ถึงเป้า จะเข้าใกล้ที่สุดเท่าที่ทำได้</p>
          <p><b>Sell only</b> — ไม่ซื้ออะไรเลย ใส่จำนวนเงินที่อยากได้ แล้วขายตัวที่เกินเป้ามากที่สุดก่อน ถ้าเว้นว่าง จะขายเฉพาะส่วนที่เกินเป้า เงินที่ได้เก็บเป็นเงินสด</p>
          <p><b>Buy and sell</b> — ขายตัวที่เกินเป้าไปซื้อตัวที่ขาด ให้ตรงเป้าพอดี (ยังไม่คิดภาษีจากกำไรที่ขาย)</p>
          <p>ถ้าตั้งเป้าให้เงินสดด้วย เงินสดจะอยู่ในแผนด้วย (ยกเว้นตอนระบุจำนวนเงินที่อยากได้จากการขาย) · ตัวที่ไม่ได้ตั้งเป้าจะไม่ถูกแตะ และไม่นับใน %</p>
        </>} />
        <div className="panel">
          <div className="rb-form">
            {KINDS.every(k => hasT(k[0])) && <div className="sim-modes" role="group" aria-label="Targets to use">
              {KINDS.map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} className={"sim-mode-btn" + (kind === k ? " active" : "")} onClick={() => setOpt({ kind: k })}>{l}</button>)}
            </div>}
            <div className="sim-modes" role="group" aria-label="Allowed trades">
              {REBALANCE_MODES.map(([v, l]) => (
                <button key={v} type="button" aria-pressed={mode === v} className={"sim-mode-btn" + (mode === v ? " active" : "")} onClick={() => setMode(v)}>{l}</button>
              ))}
            </div>
            {selling
              ? <label>Cash to raise ({ccySym(base)})<input type="number" min="0" step="any" placeholder="optional" value={raise} onChange={e => setRaise(e.target.value)} /></label>
              : <label>New money ({ccySym(base)})<input type="number" min="0" step="any" placeholder="0.00" value={add} onChange={e => setAdd(e.target.value)} /></label>}
            <label>Fee (% per trade)<input type="number" min="0" step="any" value={opt.fee} onChange={e => setOpt({ fee: e.target.value })} /></label>
            {!selling && !cashTarget && cashBase > 0.005 && (
              <label className="rb-check"><input type="checkbox" checked={opt.useCash} onChange={e => setOpt({ useCash: e.target.checked })} />
                Also use the {money(cashBase)} cash I have</label>
            )}
          </div>
          {cashTarget && <Hint>Cash has a {tgt[cashName]}% target, so the {money(cashBase)} you have is part of the plan.</Hint>}
        </div>
      </section>

      <section>
        <h2>Plan</h2>
        {R.empty === "no-targets" ? (
          <div className="panel"><div className="empty">
            No {KINDS.map(k => k[1].slice(3)).join(" or ")} targets for this portfolio yet.{" "}
            <button type="button" className="link-btn" onClick={onOpenTargets}>Set them in Holdings → Allocation</button>
          </div></div>
        ) : R.empty ? <div className="panel"><div className="empty">Nothing held yet — enter some new money to plan the first buys.</div></div> : <>
          {R.short && raising && <div className="sim-warn">⚠ Selling everything with a target brings in {money(R.totSell - R.totFee)}, less than the {money(+raise)} you want</div>}
          <div className="cards cards-3">
            {!selling && <Card label="To buy" value={R.totBuy} format={money} delta={R.totFee > 0.005 ? `+ ${money(R.totFee)} fees` : "no fees"} />}
            {mode !== "buy" && <Card label="To sell" value={R.totSell} format={money}
              delta={selling && R.totFee > 0.005 ? `${money(R.totSell - R.totFee)} after fees` : "before any tax on gains"} />}
            <Card label="Largest drift after" value={R.driftAfter} format={v => v.toFixed(1) + " pp"}
              delta={R.driftBefore == null ? "" : `${R.driftBefore.toFixed(1)} pp now`} deltaCls={R.driftAfter < R.driftBefore - 0.05 ? "pos" : ""} />
            <Card label="Cash after" value={R.cashAfter} format={money} delta={`${money(cashBase)} now`} />
          </div>
          <div className="panel table-wrap sim-table">
            <table className="rb-table">
              <thead><tr><th className="left">{kind === "type" ? "Asset type" : "Ticker"}</th><th>Trade</th><th>Amount</th><th>Now</th><th>After</th><th>Target</th></tr></thead>
              <tbody>{R.rows.map(r => {
                const idle = Math.abs(r.trade) < 0.005, units = unitsOf(r);
                return (
                  <tr key={r.name} className={r.isCash ? "muted" : ""}>
                    <td className="left ticker">{r.name}{!r.isCash && !r.value ? " (new)" : ""}</td>
                    <td className={idle || r.isCash ? "muted" : r.trade > 0 ? "pos" : "neg"}>{idle ? "–" : r.isCash ? "change" : `${r.trade > 0 ? "buy" : "sell"}${units ? " " + units : ""}`}</td>
                    <td>{idle ? "–" : r.isCash ? fmtSigned(r.trade, base) : money(Math.abs(r.trade))}</td>
                    <td>{pct(r.before)}</td><td><b>{pct(r.afterPct)}</b></td><td>{pct(r.target)}</td>
                  </tr>
                );
              })}</tbody>
            </table>
            <Hint>
              {nothing && <>{selling ? "Nothing is above its target, so there is nothing to sell. Enter the cash you want to raise to sell anyway. "
                : mode === "both" ? "Everything is on target — nothing to trade. " : "Nothing to buy: enter new money"}{mode === "buy" && (cashTarget ? " (cash is at or below its own target). " : ", use your cash, or allow selling. ")}</>}
              {raising && tgt[cashName] > 0 && "Cash is left out, so the targets are shown as shares of the rest. "}
              {selling && !raising && !cashTarget && R.totSell > 0 && "The proceeds stay as cash and make up the missing part of the After column. "}
              {kind === "type" && "Amounts are per asset type: you pick what to trade inside each. "}
              {R.excluded.length > 0 && <>Left alone because they have no target: <b>{R.excluded.join(", ")}</b>. Percentages are of the rows above. </>}
              This only does the arithmetic for the targets you set; no order is placed.
            </Hint>
          </div>
        </>}
      </section>
    </>
  );
}
