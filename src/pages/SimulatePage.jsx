import { useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { fmtSh, fmtMoney, fmtSigned, loadPref, savePref } from "../lib/portfolio.js";
import { ccySym } from "../lib/assets.js";
import { newBuyRow, newTgtRow, simulateTrades, solveTargets } from "../lib/sim.js";
import { useAnime } from "../hooks/anime.js";
import { CountUp, Hint } from "../components/common.jsx";
import RebalancePlan from "../components/RebalancePlan.jsx";
import { SuggestInput } from "../components/Select.jsx";

const MODES = [["buy", "New buy or sell"], ["target", "Target weight"], ["plan", "Rebalance"]];

export default function SimulatePage({ active, holdings, cashBase, base, targets, onOpenTargets }) {
  const usd = v => fmtMoney(v, base);
  const [mode, setModeState] = useState(() => { const m = loadPref("simMode", "buy"); return MODES.some(x => x[0] === m) ? m : "buy"; });
  const setMode = m => { setModeState(m); savePref("simMode", m); };
  const [buyRows, setBuyRows] = useState(() => [newBuyRow()]);
  const [tgtRows, setTgtRows] = useState(() => [newTgtRow()]);

  const rows = mode === "buy" ? buyRows : tgtRows;
  const setRows = mode === "buy" ? setBuyRows : setTgtRows;
  const typeOf = ticker => holdings.find(p => p.ticker === ticker)?.assetType;

  const heldOf = ticker => holdings.reduce((n, p) => n + (p.ticker === ticker.trim().toUpperCase() ? p.shares : 0), 0);

  const result = useMemo(
    () => (mode === "buy" ? simulateTrades(buyRows, holdings, cashBase) : solveTargets(tgtRows, holdings, cashBase)),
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

  const tabs = (
    <div className="sim-modes">
      {MODES.map(([k, l]) => <button key={k} type="button" aria-pressed={mode === k} className={"sim-mode-btn" + (mode === k ? " active" : "")} onClick={() => setMode(k)}>{l}</button>)}
    </div>
  );
  if (mode === "plan") return <>{tabs}<RebalancePlan key={base} holdings={holdings} cashBase={cashBase} base={base} targets={targets} onOpenTargets={onOpenTargets} /></>;

  return (
    <>
      {tabs}
      <section>
        <h2>Simulate trades <span style={{ color: "var(--muted)", fontWeight: 500, fontSize: "calc(13px * var(--fs))" }}>· amounts in {base}</span></h2>
        <div className="panel">
          <div ref={rowsRef}>
            {rows.map(r => (
              <SimRow key={r.id} row={r} mode={mode} tickers={holdings.map(p => p.ticker)} held={heldOf(r.ticker)} removable={rows.length > 1} sym={ccySym(base)}
                onChange={(f, v) => update(r.id, f, v)} onRemove={() => removeRow(r.id)} />
            ))}
          </div>
          <button type="button" className="sim-add-row" onClick={addRow}>+ Add ticker</button>
          <Hint>{mode === "buy"
            ? <>Pick <b>Buy</b> or <b>Sell</b> per row, then enter shares <b>or</b> the total: what you pay including the fee, or what you receive after it. Live price auto-fills when you pick a ticker you hold. Add more rows to simulate several trades at once.</>
            : <>"If I want these stocks to be X% of my portfolio, how much do I buy or sell?" — a position above its target is sold down; buys and sells settle through cash and are solved together.</>}
          </Hint>
        </div>
      </section>

      <section>
        <h2>Result</h2>
        <SimResult mode={mode} result={result} active={active} usd={usd} base={base} typeOf={typeOf} />
      </section>
    </>
  );
}

function SimRow({ row: r, mode, removable, onChange, onRemove, sym, tickers, held }) {
  const sell = mode === "buy" && r.side === "sell";
  const input = (f, props) => <input value={r[f]} onChange={e => onChange(f, e.target.value)} {...props} />;
  return (
    <div className="sim-row">
      {mode === "buy" && (
        <div className="sim-modes sim-side" role="group" aria-label="Buy or sell">
          {[["buy", "Buy"], ["sell", "Sell"]].map(([k, l]) => (
            <button key={k} type="button" aria-pressed={(r.side === "sell") === (k === "sell")}
              className={"sim-mode-btn side-" + k + ((r.side === "sell") === (k === "sell") ? " active" : "")} onClick={() => onChange("side", k)}>{l}</button>
          ))}
        </div>
      )}
      <label>Ticker<SuggestInput value={r.ticker} onChange={v => onChange("ticker", v)} suggestions={tickers} placeholder="VOO" /></label>
      {mode === "target" && <label>Target %{input("pct", { type: "number", step: "0.1", min: "0", max: "100", placeholder: "25" })}</label>}
      <label>Price{input("price", { type: "number", step: "0.01", min: "0", placeholder: "0.00" })}</label>
      {mode === "buy" && <>
        <label><span className="sim-lbl">Shares{sell && held > 0 &&
          <button type="button" className="link-btn" title={`Sell all ${held} you hold`} onClick={e => { e.preventDefault(); onChange("shares", String(held)); }}>all</button>}</span>{input("shares", { type: "number", step: "0.0001", min: "0", placeholder: "0.000" })}</label>
        <label>{sell ? "or Total received" : "or Total paid"}{input("amount", { type: "number", step: "0.01", min: "0", placeholder: "0.00" })}</label>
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

/** One result: the number that matters, then the lines it comes from. rows: [label, text, class] */
function ResultCard({ label, sub, value, format, cls = "", rows }) {
  return (
    <div className="card sim-card">
      <div className="label">{label}{sub && <span className="sim-card-sub">{sub}</span>}</div>
      <div className={"value " + cls}><CountUp value={value} format={format} /></div>
      <dl>
        {rows.filter(Boolean).map(([k, v, c]) => <div key={k}><dt>{k}</dt><dd className={c}>{v}</dd></div>)}
      </dl>
    </div>
  );
}

function SimResult({ mode, result: R, active, usd, base, typeOf }) {
  const ref = useRef(null);
  const shape = R.empty ? "empty:" + R.empty : mode + ":" + R.dilution.map(d => d.t).join(",");
  useAnime(ref, root => {
    if (!root.querySelector(".card")) return; // empty state: nothing to animate
    animate(".card, .sim-warn", { opacity: { from: 0, to: 1 }, y: { from: 10, to: 0 }, scale: { from: 0.97, to: 1 }, duration: 420, ease: "outQuart", delay: stagger(50) });
    animate("tbody tr", { opacity: { from: 0, to: 1 }, x: { from: -8, to: 0 }, duration: 380, ease: "outQuart", delay: stagger(30, { start: 120 }) });
  }, [shape], active);

  if (R.empty) return <div ref={ref}><div className="panel"><div className="empty">{R.empty}</div></div></div>;
  const short = R.shortfall > 0.005;
  const buy = mode === "buy";
  const change = d => (Math.abs(d) < 0.005 ? usd(0) : fmtSigned(d, base));
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  return (
    <div ref={ref}>
      {R.capped?.map((c, i) => (
        <div key={i} className="sim-warn">⚠ {c.have > 0
          ? <>You have {fmtSh(c.have, typeOf(c.ticker))} {c.ticker} left to sell, not {fmtSh(c.wanted, typeOf(c.ticker))} — the result sells {fmtSh(c.have, typeOf(c.ticker))}</>
          : <>No {c.ticker} left to sell — that row is ignored</>}</div>
      ))}
      {short && <div className="sim-warn">⚠ Not enough cash — need {usd(R.shortfall)} more (these trades cost {usd(R.netOut)}{R.totSell > 0 ? " after selling" : ""}, you have {usd(R.cash)} cash)</div>}

      <div className="cards cards-3">
        <ResultCard label={R.netOut < 0 ? "Net cash received" : R.totSell > 0 ? "Net cash to pay" : "Total paid"}
          sub={count(buy ? R.trades.length : Object.keys(R.deltaByTicker).length, "trade")} value={Math.abs(R.netOut)} format={usd}
          rows={[R.totBuy > 0 && ["Buy", usd(R.totBuy), "pos"], R.totSell > 0 && ["Sell", usd(R.totSell), "neg"], ["Fee", usd(R.totFee)]]} />
        <ResultCard label="Cash after" value={R.newCash} format={usd} cls={short ? "neg" : ""}
          rows={[["Before", usd(R.cash)], ["Change", change(R.newCash - R.cash)], short && ["Still missing", usd(R.shortfall), "neg"]]} />
        <ResultCard label="Portfolio after" sub="incl. cash" value={R.newGrand} format={usd}
          rows={[["Before", usd(R.grandNow)], ["Change", change(R.newGrand - R.grandNow)], short && ["Includes new money", usd(R.shortfall)]]} />
      </div>

      {buy ? (
        <div className="panel table-wrap sim-table">
          <table>
            <thead><tr><th className="left">Ticker</th><th>Action</th><th>Price</th><th>Value</th><th>Fee</th></tr></thead>
            <tbody>
              {R.trades.map((t, i) => (
                <tr key={i}>
                  <td className="ticker left">{t.ticker}</td>
                  <td className={t.side === "buy" ? "pos" : "neg"}>{t.side} {fmtSh(t.shares, typeOf(t.ticker))} shares</td>
                  <td>{usd(t.price)}</td>
                  <td>{usd(t.value)}</td>
                  <td>{usd(t.fee)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="panel table-wrap sim-table">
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
      )}

      <div className="panel table-wrap sim-table">
        <table>
          <thead><tr><th className="left">Ticker</th><th>Weight before</th><th>Weight after</th><th>Change</th></tr></thead>
          <tbody>
            {R.dilution.map(r => {
              const d = r.after - r.before;
              return (
                <tr key={r.t}>
                  <td className="ticker left">{r.t}{r.isNew ? " (new)" : ""}</td>
                  <td>{r.before.toFixed(2)}%</td>
                  <td className={r.isTarget ? (d >= 0 ? "pos" : "neg") : ""}>{r.after.toFixed(2)}%</td>
                  <td className={d >= 0 ? "pos" : "neg"}>{(d >= 0 ? "+" : "") + d.toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Hint>Buys are paid from your cash and sells go back into it, so the portfolio total only changes by the fees{buy ? " (and by the difference, if you sell at another price than the live one)" : ""}.</Hint>
      </div>
    </div>
  );
}
