import { useMemo, useState } from "react";
import { fmtMoney } from "../lib/portfolio.js";
import { ASSET_TYPES } from "../lib/assets.js";
import { chosenQuote, chosenTicker, applyImportChoices, mergeImport } from "../lib/importReview.js";
import { AssetBadge } from "../pages/ActivityPage.jsx";
import { Hint } from "./common.jsx";
import Select from "./Select.jsx";

// Switching type keeps the market valid: Thailand only where a .BK listing exists
const withType = (r, type) => {
  const thOk = !!r.found.th || r.ticker.endsWith(".BK");
  const market = type === "fund" ? "th"
    : type === "crypto" ? "us"
    : thOk && (r.market === "th" || !r.found.us) ? "th" : "us";
  return { type, market };
};

const fmtQuote = q => fmtMoney(q.price, q.currency === "THB" ? "THB" : "USD");

/**
 * CSV import step: one row per ticker, choose its asset type (and US / Thailand market for stocks and
 * ETFs). Preselected from what was found on Yahoo / Finnomena; the price column shows what the choice
 * will be priced at, so a wrong pick stands out against the price in the CSV.
 */
export default function ImportReview({ fileName, rows: initial, splits = [], txs = [], existing = [], onConfirm, onCancel }) {
  const [rows, setRows] = useState(initial);
  const update = (ticker, patch) => setRows(rs => rs.map(r => (r.ticker === ticker ? { ...r, ...patch } : r)));
  const missing = rows.filter(r => !chosenQuote(r)).length;
  // Adding to a portfolio with data: rows already saved are skipped (depends on the choices: PTT vs PTT.BK)
  const { added, skipped } = useMemo(() => mergeImport(existing, applyImportChoices(txs, rows)), [existing, txs, rows]);
  const total = rows.reduce((s, r) => s + r.rowCount, 0);

  return (
    <div className="panel import-review">
      <h2>What is each ticker in “{fileName}”?</h2>
      <Hint style={{ marginTop: 0, marginBottom: 14 }}>
        Choose the asset type for every ticker before importing — it decides where prices come from.
        The best match is preselected; compare <b>Price now</b> with <b>Your price</b> to spot a wrong pick.
      </Hint>
      {splits.length > 0 && (
        <div className="ir-splits">
          <b>Stock split{splits.length > 1 ? "s" : ""}</b> — imported as one Split row each
          (units × ratio, cost unchanged, no money moved):
          <ul>
            {splits.map((c, i) => (
              <li key={c.ticker + c.date + i}>
                <span className="ticker">{c.ticker}</span>{" "}
                {c.kind === "missing" ? <>on {c.date}{" "}
                  <span className="ir-warn">⚠ no ratio in the file and no split on Yahoo within 7 days of this date —
                    imported without a ratio (no effect on units); set it on the Activity page</span></>
                  : <><span className="split-ratio">{c.splitTo}:{c.splitFrom}</span> on {c.date}{" "}
                  {c.kind === "file" ? <span className="ir-muted">(ratio from your file)</span>
                    : c.kind === "lookup" ? <span className="pos">✓ ratio and date from Yahoo</span>
                    : c.yahoo === true ? <span className="pos">✓ Sell + Split pair, matches Yahoo</span>
                    : c.yahoo === false ? <span className="ir-warn">⚠ Sell + Split pair, no matching split on Yahoo — ratio taken from your units</span>
                    : <span className="ir-muted">(Sell + Split pair, ratio taken from your units)</span>}</>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="left">Ticker</th><th>Your price</th>
              <th className="left">Asset type</th><th className="left">Market</th>
              <th className="left">Saved as</th><th>Price now</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => {
              const q = chosenQuote(r);
              const hasMarket = r.type === "stock" || r.type === "etf";
              return (
                <tr key={r.ticker}>
                  <td className="ticker left">{r.ticker}
                    {r.rowCount > 1 && <span className="ccy-badge">×{r.rowCount}</span>}</td>
                  <td>{r.avgPrice != null ? r.avgPrice.toLocaleString("en-US", { maximumFractionDigits: 4 }) : "–"}
                    {r.statedCcy && <span className="ccy-badge">{r.statedCcy}</span>}</td>
                  <td className="left">
                    <Select className="ir-type" value={r.type} onChange={v => update(r.ticker, withType(r, v))} ariaLabel={`Asset type of ${r.ticker}`}
                      options={ASSET_TYPES.map(a => ({ value: a.id, label: a.label }))} />
                  </td>
                  <td className="left">
                    {hasMarket ? (
                      <div className="sim-modes ir-market">
                        <button type="button" className={"sim-mode-btn" + (r.market === "us" ? " active" : "")}
                          onClick={() => update(r.ticker, { market: "us" })}>US</button>
                        <button type="button" className={"sim-mode-btn" + (r.market === "th" ? " active" : "")}
                          disabled={!r.found.th && !r.ticker.endsWith(".BK")}
                          title={r.found.th ? "" : "Not listed on the Thai exchange"}
                          onClick={() => update(r.ticker, { market: "th" })}>Thailand</button>
                      </div>
                    ) : <span className="ir-muted">{r.type === "fund" ? "Thailand" : "—"}</span>}
                  </td>
                  <td className="left"><span className="ir-saved">{chosenTicker(r)}</span> <AssetBadge type={r.type} /></td>
                  <td>{q ? fmtQuote(q) : <span className="ir-warn" title="No live price for this choice">⚠ not found</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Hint>
        {missing > 0 && <><b className="ir-warn">{missing} ticker{missing > 1 ? "s have" : " has"} no live price</b> for the chosen type — check the type, or import anyway and fix it later. </>}
        Thai stocks and funds whose currency isn't stated in the CSV are imported as paid in THB.
      </Hint>
      {existing.length > 0 && (
        <div className="ir-merge">
          Adding to {existing.length} saved transactions: <b>{added} new</b>
          {skipped > 0 && <> · <b>{skipped}</b> already in this portfolio — skipped, the saved version is kept</>}
        </div>
      )}
      <div className="tx-form-actions" style={{ marginTop: 14 }}>
        <button type="button" className="btn-primary" disabled={!added} onClick={() => onConfirm(rows)}>
          {!added ? "Nothing new to import" : `Import ${added}${added !== total ? ` of ${total}` : ""} transactions`}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
