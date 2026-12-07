import { useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { fmtSh, fmtMoney, loadPref, savePref } from "../lib/portfolio.js";
import { ccySym } from "../lib/assets.js";
import { newBuyRow, newTgtRow, simulateBuys, solveTargets } from "../lib/sim.js";
import { useAnime } from "../hooks/anime.js";
import { Card, Hint } from "../components/common.jsx";
import { SuggestInput } from "../components/Select.jsx";

export default function SimulatePage({ active, holdings, cashBase, base }) {
  const usd = v => fmtMoney(v, base);
  const [mode, setModeState] = useState(() => (loadPref("simMode", "buy") === "target" ? "target" : "buy"));
  const setMode = m => { setModeState(m); savePref("simMode", m); };
  const [buyRows, setBuyRows] = useState(() => [newBuyRow()]);
  const [tgtRows, setTgtRows] = useState(() => [newTgtRow()]);

  const rows = mode === "buy" ? buyRows : tgtRows;
  const setRows = mode === "buy" ? setBuyRows : setTgtRows;
  const typeOf = ticker => holdings.find(p => p.ticker === ticker)?.assetType;

  const result = useMemo(
    () => (mode === "buy" ? simulateBuys(buyRows, holdings, cashBase) : solveTargets(tgtRows, holdings, cashBase)),
    [mode, buyRows, tgtRows, holdings, cashBase]);

  const update = (id, field, value) => setRows(rs => rs.map(r => {
    if (r.id !== id) return r;
    const next = { ...r, [field]: value };
    // Picking a held ticker auto-fills its live price, converted to the portfolio currency (if price is empty)
    if (field === "ticker") {
      const h = holdings.find(p => p.ticker === value.trim().toUpperCase());
      if (h?.livePriceBase != null && !r.price) next.price = h.livePriceBase.toFixed(h.livePriceBase < 1 ? 6 : 2);
    }
    return next;
  }));
  const addRow = () => setRows(rs => [...rs, mode === "buy" ? newBuyRow() : newTgtRow()]);
  const removeRow = id => setRows(rs => (rs.length > 1 ? rs.filter(r => r.id !== id) : rs));

  // New input rows slide in
  const rowsRef = useRef(null);
  useAnime(rowsRef, root => {
    const last = root.querySelector(".sim-row:last-child");
    if (last && rows.length > 1) animate(last, { opacity: { from: 0, to: 1 }, y: { from: -10, to: 0 }, duration: 380, ease: "outQuart" });
  }, [rows.length, mode], active);

  return (
    <>
      <section>
        <h2>Simulate a buy <span style={{ color: "var(--muted)", fontWeight: 500, fontSize: 13 }}>· amounts in {base}</span></h2>
        <div className="panel">
          <div className="sim-modes">
            <button className={"sim-mode-btn" + (mode === "buy" ? " active" : "")} onClick={() => setMode("buy")}>New buy or sell</button>
            <button className={"sim-mode-btn" + (mode === "target" ? " active" : "")} onClick={() => setMode("target")}>Target weight</button>
          </div>
          <div ref={rowsRef}>
            {rows.map(r => (
              <SimRow key={r.id} row={r} mode={mode} tickers={holdings.map(p => p.ticker)} removable={rows.length > 1} sym={ccySym(base)}
                onChange={(f, v) => update(r.id, f, v)} onRemove={() => removeRow(r.id)} />
            ))}
          </div>
          <button type="button" className="sim-add-row" onClick={addRow}>+ Add ticker</button>
          <Hint>{mode === "buy"
            ? <>Enter shares <b>or</b> the total paid per ticker — the other is filled from the price. Live price auto-fills when you pick an existing ticker. Add more tickers to simulate several buys at once.</>
            : <>"If I want these stocks to be X% of my portfolio, how much do I buy or sell?" — a position above its target is sold down; buys and sells settle through cash and are solved together.</>}
          </Hint>
        </div>
      </section>

      <section>
        <h2>Result</h2>
        <SimResult mode={mode} result={result} active={active} usd={usd} />
      </section>
    </>
  );
}

function SimRow({ row: r, mode, removable, onChange, onRemove, sym, tickers }) {
  const input = (f, props) => <input value={r[f]} onChange={e => onChange(f, e.target.value)} {...props} />;
  return (
    <div className="sim-row">
      <label>Ticker<SuggestInput value={r.ticker} onChange={v => onChange("ticker", v)} suggestions={tickers} placeholder="VOO" /></label>
      {mode === "target" && <label>Target %{input("pct", { type: "number", step: "0.1", min: "0", max: "100", placeholder: "25" })}</label>}
      <label>Buy price{input("price", { type: "number", step: "0.01", min: "0", placeholder: "0.00" })}</label>
      {mode === "buy" && <>
        <label>Shares{input("shares", { type: "number", step: "0.0001", min: "0", placeholder: "0.000" })}</label>
        <label>or Total paid{input("amount", { type: "number", step: "0.01", min: "0", placeholder: "0.00" })}</label>
      </>}
      <label>Fee<span className="fee-field">
        {input("fee", { type: "number", step: "any", min: "0" })}
        <button type="button" className="fee-unit" title="Toggle % / $"
          onClick={() => onChange("feeUnit", r.feeUnit === "$" ? "%" : "$")}>{r.feeUnit === "$" ? sym : "%"}</button>
      </span></label>
      {removable && <button type="button" className="sim-row-del" title="Remove ticker" onClick={onRemove}>✕</button>}
    </div>
  );
}

function SimResult({ mode, result: R, active, usd }) {
  const ref = useRef(null);
  const shape = R.empty ? "empty:" + R.empty : mode + ":" + R.dilution.map(d => d.t).join(",");
  useAnime(ref, root => {
    if (!root.querySelector(".card")) return; // empty state: nothing to animate
    animate(".card, .sim-warn", { opacity: { from: 0, to: 1 }, y: { from: 10, to: 0 }, scale: { from: 0.97, to: 1 }, duration: 420, ease: "outQuart", delay: stagger(50) });
    animate("tbody tr", { opacity: { from: 0, to: 1 }, x: { from: -8, to: 0 }, duration: 380, ease: "outQuart", delay: stagger(30, { start: 120 }) });
  }, [shape], active);

  if (R.empty) return <div ref={ref}><div className="panel"><div className="empty">{R.empty}</div></div></div>;
  const short = R.shortfall > 0.005;

  return (
    <div ref={ref}>
      {short && (mode === "buy"
        ? <div className="sim-warn">⚠ Not enough cash — need {usd(R.shortfall)} more (these buys cost {usd(R.totPaid)}, you have {usd(R.cash)} cash)</div>
        : <div className="sim-warn">⚠ Not enough cash — need {usd(R.shortfall)} more (net {usd(R.netOut)} out after selling, you have {usd(R.cash)} cash)</div>)}

      {mode === "buy" ? (
        <div className="cards">
          <Card label="Tickers bought" text={Object.keys(R.buyByTicker).length} />
          <Card label="Total invested" value={R.totInvested} format={usd} />
          <Card label="Total fee" value={R.totFee} format={usd} />
          <Card label="Total paid" value={R.totPaid} format={usd} delta="invested + fee" />
          <Card label="Cash after" value={R.newCash} format={usd} cls={short ? "neg" : ""} delta={"was " + usd(R.cash)} />
          <Card label="Portfolio total after" value={R.newGrand} format={usd} delta={"was " + usd(R.grandNow)} />
        </div>
      ) : (
        <>
          <div className="cards">
            <Card label="Trades" text={Object.keys(R.deltaByTicker).length} />
            <Card label="Total to buy" value={R.totBuy} format={usd} cls="pos" />
            <Card label="Total to sell" value={R.totSell} format={usd} cls="neg" />
            <Card label="Total fee" value={R.totFee} format={usd} />
            <Card label="Cash after" value={R.newCash} format={usd} cls={short ? "neg" : ""} delta={"was " + usd(R.cash)} />
            <Card label="Portfolio total after" value={R.newGrand} format={usd} delta={"was " + usd(R.grandNow)} />
          </div>
          <div className="panel table-wrap" style={{ marginTop: 16 }}>
            <table>
              <thead><tr><th className="left">Ticker</th><th>Now → target</th><th>Action</th><th>Value</th><th>Fee</th></tr></thead>
              <tbody>
                {R.plan.map(p => {
                  const now = R.grandNow ? p.existing / R.grandNow * 100 : 0;
                  return (
                    <tr key={p.ticker}>
                      <td className="ticker left">{p.ticker}{!R.map[p.ticker] ? " (new)" : ""}</td>
                      <td>{now.toFixed(2)}% → {p.pct}%</td>
                      <td>{p.act === "hold" ? <span style={{ color: "var(--muted)" }}>on target</span>
                        : p.act === "buy" ? <span className="pos">buy {fmtSh(p.shares, typeOf(p.ticker))} shares</span>
                        : <span className="neg">sell {fmtSh(p.shares, typeOf(p.ticker))} shares</span>}</td>
                      <td>{p.act === "hold" ? "–" : usd(Math.abs(p.D))}</td>
                      <td>{p.act === "hold" ? "–" : usd(p.fee)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Hint>Buys and sells are solved together and settled through cash, so each ticker hits its target weight and the total only changes by fees.</Hint>
          </div>
        </>
      )}

      <div className="panel table-wrap" style={{ marginTop: 16 }}>
        <table>
          <thead><tr><th className="left">Ticker</th><th>Weight before</th><th>Weight after</th><th>Change</th></tr></thead>
          <tbody>
            {R.dilution.map(r => {
              const d = r.after - r.before;
              return (
                <tr key={r.t}>
                  <td className="ticker left">{r.t}{r.isNew ? " (new)" : ""}</td>
                  <td>{r.before.toFixed(2)}%</td>
                  <td className={r.isTarget ? "pos" : ""}>{r.after.toFixed(2)}%</td>
                  <td className={d >= 0 ? "pos" : "neg"}>{(d >= 0 ? "+" : "") + d.toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Hint>Buys are funded from your cash — cash drops by the total paid, so the portfolio total only changes by the fees.</Hint>
      </div>
    </div>
  );
}
