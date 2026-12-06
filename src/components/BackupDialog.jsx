import { useRef, useState } from "react";
import * as api from "../lib/api.js";
import { downloadBlob, today, slug } from "../lib/exportImage.js";
import { totalPaid, investedOf } from "../lib/portfolio.js";
import { txCcy } from "../lib/assets.js";
import { isRatioSplit, fmtRatio } from "../lib/splits.js";
import { Modal, ConfirmDialog, Icon } from "./common.jsx";

const csvCell = v => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Transactions as CSV, with headers the importer reads back (split ratios are informational). */
function txCsv(txs, portfolioNames) {
  const withPf = !!portfolioNames;
  const head = ["Date", ...(withPf ? ["Portfolio"] : []), "Ticker", "Asset type", "Action", "Shares", "Price", "Currency",
    "Total paid", "Fee", "Invested", "FX", "Split ratio", "Note"];
  const rows = txs.map(t => [
    t.date.toISOString().slice(0, 10), ...(withPf ? [portfolioNames[t.pid] || ""] : []), t.ticker, t.assetType || "",
    t.action, isRatioSplit(t) ? "" : t.shares, isRatioSplit(t) ? "" : t.price, txCcy(t),
    isRatioSplit(t) ? "" : totalPaid(t), t.fee ?? "", isRatioSplit(t) ? "" : investedOf(t), t.fx ?? "",
    isRatioSplit(t) ? fmtRatio(t) : "", t.note || "",
  ]);
  return "﻿" + [head, ...rows].map(r => r.map(csvCell).join(",")).join("\n"); // BOM so Excel reads Thai text
}

/**
 * Backup & export: a full JSON backup of everything entered (portfolios, transactions, cash wallet,
 * notes, tags, watchlist, targets), restore from such a file, and the current view's transactions as CSV.
 */
export default function BackupDialog({ onClose, txs, viewName, portfolios, isAll }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const [pending, setPending] = useState(null); // parsed backup waiting for confirmation

  const download = async () => {
    setBusy("backup"); setMsg(null);
    const b = await api.loadBackup();
    setBusy(null);
    if (!b) { setMsg({ err: true, text: "Couldn't reach the local server — is it running?" }); return; }
    downloadBlob(new Blob([JSON.stringify(b, null, 2)], { type: "application/json" }), `portfolio-backup-${today()}.json`);
    setMsg({ text: "Backup downloaded." });
  };

  const pick = async e => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const b = JSON.parse(await f.text());
      if (b?.app !== "portfolio-tracker" || !Array.isArray(b?.index?.portfolios)) throw new Error();
      const txCount = Object.values(b.portfolios || {}).reduce((s, p) => s + (p?.transactions?.transactions?.length || 0), 0);
      setPending({ b, name: f.name, txCount });
    } catch { setMsg({ err: true, text: "That file isn't a portfolio-tracker backup." }); }
  };

  const restore = async () => {
    const { b } = pending;
    setPending(null); setBusy("restore");
    try {
      await api.restoreBackup(b);
      window.location.reload();
    } catch (err) {
      setBusy(null);
      setMsg({ err: true, text: "Restore failed: " + err.message });
    }
  };

  const csv = () => {
    const names = isAll ? Object.fromEntries(portfolios.map(p => [p.id, p.name])) : null;
    downloadBlob(new Blob([txCsv(txs, names)], { type: "text/csv;charset=utf-8" }), `transactions-${slug(viewName) || "portfolio"}-${today()}.csv`);
    setMsg({ text: `${txs.length} transactions exported.` });
  };

  return (
    <>
      <Modal onClose={onClose} labelledBy="backupTitle" className="modal-backup">
        <h3 id="backupTitle">Backup & export</h3>
        <div className="bk-list">
          <div className="bk-item">
            <div><b>Full backup</b><span>Every portfolio, transaction, the cash wallet, notes, tags, watchlist and targets — one .json file.</span></div>
            <button type="button" className="btn-primary" onClick={download} disabled={!!busy}><Icon.download /> {busy === "backup" ? "Preparing…" : "Download"}</button>
          </div>
          <div className="bk-item">
            <div><b>Restore from backup</b><span>Replaces all current data with the file's. A copy of what's here now is saved to data/backups first.</span></div>
            <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={!!busy}>{busy === "restore" ? "Restoring…" : "Choose file…"}</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={pick} />
          </div>
          <div className="bk-item">
            <div><b>Transactions as CSV</b><span>{viewName} · {txs.length} rows. Opens in Excel / Numbers and can be imported again (split ratios excepted — use the full backup for those).</span></div>
            <button type="button" className="btn-secondary" onClick={csv} disabled={!txs.length}><Icon.download /> CSV</button>
          </div>
        </div>
        <p className="bk-hint">Charts: use the <b>PNG</b> button on Portfolio value over time (Performance) and on Allocation (Holdings).</p>
        {msg && <div className={"bk-msg" + (msg.err ? " err" : "")} role="status">{msg.text}</div>}
        <div className="modal-actions"><button type="button" className="btn-secondary" onClick={onClose}>Close</button></div>
      </Modal>
      {pending && (
        <ConfirmDialog title="Replace all data with this backup?" confirmLabel="Restore" danger
          onConfirm={restore} onCancel={() => setPending(null)}>
          <p><b>{pending.name}</b> — {pending.b.index.portfolios.length} portfolio{pending.b.index.portfolios.length === 1 ? "" : "s"},
            {" "}{pending.txCount} transactions, exported {String(pending.b.exportedAt || "").slice(0, 10) || "at an unknown date"}.</p>
          <p>Everything currently in the app is replaced. A copy of the current data is saved to <b>data/backups/</b> first, so this can be undone by restoring that file.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
