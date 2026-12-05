import { useRef, useState } from "react";
import { animate } from "animejs";
import { Icon } from "./common.jsx";
import { useAnime } from "../hooks/anime.js";

// existing: transactions already in the portfolio — the CSV is then added to them (onCancel goes back)
export default function Dropzone({ portfolioName, onFile, onManual, existing = 0, onCancel }) {
  const [over, setOver] = useState(false);
  const input = useRef(null);
  const ref = useRef(null);

  useAnime(ref, root => {
    animate(root, { opacity: { from: 0, to: 1 }, scale: { from: 0.96, to: 1 }, duration: 600, ease: "outQuart" });
    animate(".dz-icon", { y: [0, -6, 0], duration: 2200, ease: "inOutSine", loop: true, delay: 600 });
  }, []);

  return (
    <>
    <div id="dropzone" ref={ref} className={over ? "dragover" : ""}
      onClick={() => input.current?.click()}
      onDragOver={e => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]); }}>
      <div className="dz-icon"><Icon.upload /></div>
      <div className="big">{existing ? "Add a CSV to" : "Drop a CSV into"} “{portfolioName}” or click to browse</div>
      {existing > 0 && (
        <div className="hint dz-merge">“{portfolioName}” already has {existing} transactions. New rows are added; rows that are
          already there (same date, ticker, action, units and price) are skipped and the saved version is kept.</div>
      )}
      <div className="hint">Expected columns: date, ticker, action (Buy/Sell/Split), price, shares, fee, invested, note<br />
        Optional: asset type (stock / etf / fund / crypto), currency (USD / THB), fx (THB per USD)<br />
        Thai month names (มกราคม–ธันวาคม) and extra summary columns are handled automatically.</div>
      <input ref={input} type="file" id="fileInput" accept=".csv,text/csv"
        onChange={e => { const f = e.target.files[0]; if (f) onFile(f); e.target.value = ""; }} />
    </div>
    <div className="dz-alt">
      {onCancel
        ? <button type="button" onClick={onCancel}>Cancel — back to the portfolio</button>
        : <>or <button type="button" onClick={onManual}>start empty and add transactions by hand</button></>}
    </div>
    </>
  );
}
