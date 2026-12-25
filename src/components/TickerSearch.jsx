import { useEffect, useRef, useState } from "react";
import { searchSymbols } from "../lib/api.js";

// Crypto is stored as the coin (BTC) and priced as BTC-USD, so a picked "-USD" pair drops the suffix
const toTicker = (symbol, type) =>
  type === "crypto" && /-USD$/i.test(symbol) ? symbol.replace(/-USD$/i, "") : symbol;

/**
 * Ticker input with a search dropdown. Typing searches Yahoo (stocks / ETFs / crypto) or the Thai
 * fund list (funds) for the selected asset type; tickers already in the portfolio are listed first.
 * Free text still works: whatever is typed is the ticker unless a suggestion is picked.
 * known: [{ ticker, name? }] of the same asset type. onPick: called with the ticker when a suggestion is chosen.
 */
export default function TickerSearch({ value, onChange, type, placeholder, known = [], onPick }) {
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [hi, setHi] = useState(0);
  const wrapRef = useRef(null);

  const q = value.trim();
  const Q = q.toUpperCase();
  const held = known
    .filter(k => !Q || k.ticker.toUpperCase().includes(Q))
    .slice(0, 5)
    .map(k => ({ symbol: k.ticker, name: k.name || "", exchange: "In portfolio", held: true }));
  const heldSet = new Set(held.map(h => h.symbol.toUpperCase()));
  const items = [...held, ...results.filter(r => !heldSet.has(toTicker(r.symbol, type).toUpperCase()))];

  // Debounced search; a newer keystroke aborts the older request
  useEffect(() => {
    if (!open || !q) { setResults([]); setLoading(false); return; }
    const ctrl = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      searchSymbols(q, type, ctrl.signal)
        .then(r => { setResults(r); setLoading(false); setHi(0); })
        .catch(() => { if (!ctrl.signal.aborted) { setResults([]); setLoading(false); } });
    }, 250);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [q, type, open]);

  // Close when clicking anywhere else
  useEffect(() => {
    if (!open) return;
    const close = e => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const pick = item => {
    const ticker = item.held ? item.symbol : toTicker(item.symbol, type);
    onChange(ticker);
    setOpen(false);
    onPick?.(ticker);
  };

  const onKeyDown = e => {
    if (!open || !items.length) {
      if (e.key === "ArrowDown") setOpen(true);
      return;
    }
    if (e.key === "ArrowDown") { e.preventDefault(); setHi(h => (h + 1) % items.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi(h => (h - 1 + items.length) % items.length); }
    else if (e.key === "Enter") { e.preventDefault(); pick(items[Math.min(hi, items.length - 1)]); }
    else if (e.key === "Escape") setOpen(false);
  };

  // Submitting the form around it (Enter, or its button) closes the menu
  useEffect(() => {
    const form = wrapRef.current?.closest("form");
    const close = () => setOpen(false);
    form?.addEventListener("submit", close);
    return () => form?.removeEventListener("submit", close);
  }, []);

  const showMenu = open && (items.length > 0 || (q && !loading));
  return (
    <div className="ts-wrap" ref={wrapRef}>
      <input type="text" placeholder={placeholder} value={value} autoComplete="off" spellCheck={false}
        role="combobox" aria-expanded={showMenu} aria-autocomplete="list"
        onChange={e => { onChange(e.target.value); setOpen(true); setHi(0); }}
        onFocus={() => setOpen(true)} onKeyDown={onKeyDown} />
      {loading && open && <span className="ts-spin spinner" />}
      {showMenu && (
        <div className="ts-menu" role="listbox">
          {items.map((it, i) => (
            <div key={(it.held ? "h:" : "r:") + it.symbol} role="option" aria-selected={i === hi}
              className={"ts-item" + (i === hi ? " hi" : "")}
              onMouseEnter={() => setHi(i)} onMouseDown={e => { e.preventDefault(); pick(it); }}>
              <span className="ts-sym">{it.held ? it.symbol : toTicker(it.symbol, type)}</span>
              <span className="ts-name">{it.name}</span>
              <span className="ts-exch">{it.exchange}</span>
            </div>
          ))}
          {!items.length && <div className="ts-empty">No matches — the typed text is used as the ticker</div>}
        </div>
      )}
    </div>
  );
}
