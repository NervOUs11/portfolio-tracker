import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { animate } from "animejs";
import { REDUCED_MOTION } from "../hooks/anime.js";

const Chevrons = () => (
  <svg className="sel-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 10l5-5 5 5M7 14l5 5 5-5" /></svg>
);
const Check = () => (
  <svg className="sel-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

const norm = o => (typeof o === "object" && o !== null ? o : { value: String(o), label: String(o) });

/** Places a fixed-position menu under (or above) an anchor, clamped to the viewport. */
function useMenuPlacement(open, anchorRef, menuRef, minWidth = 0) {
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const place = () => {
      const r = anchorRef.current?.getBoundingClientRect();
      if (!r) return;
      const w = Math.min(Math.max(r.width, minWidth), window.innerWidth - 24);
      const left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
      const h = menuRef.current?.offsetHeight || 200;
      const roomBelow = window.innerHeight - r.bottom - 12;
      const up = h > roomBelow && r.top - 12 > roomBelow;
      const maxH = Math.min(300, Math.max(120, (up ? r.top : window.innerHeight - r.bottom) - 16));
      setPos({ left, w, maxH, up, top: up ? undefined : r.bottom + 4, bottom: up ? window.innerHeight - r.top + 4 : undefined });
    };
    place();
    // Close-on-scroll is simpler than following the anchor (matches InfoTip)
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);
  return pos;
}

function usePopIn(menuRef, pos) {
  const shown = useRef(false);
  useLayoutEffect(() => {
    if (!pos) { shown.current = false; return; }
    if (shown.current || REDUCED_MOTION || !menuRef.current) return;
    shown.current = true;
    animate(menuRef.current, {
      opacity: { from: 0, to: 1 }, scale: { from: 0.96, to: 1 }, y: { from: pos.up ? 4 : -4, to: 0 },
      duration: 160, ease: "outQuart",
    });
  }, [pos]);
}

/** Closes on outside mousedown and on page scroll. */
function useDismiss(open, setOpen, refs) {
  useEffect(() => {
    if (!open) return;
    const off = e => { if (!refs.some(r => r.current?.contains(e.target))) setOpen(false); };
    const scroll = e => { if (!refs.some(r => r.current?.contains(e.target))) setOpen(false); };
    document.addEventListener("mousedown", off);
    window.addEventListener("scroll", scroll, true);
    return () => { document.removeEventListener("mousedown", off); window.removeEventListener("scroll", scroll, true); };
  }, [open]);
}

/**
 * App-styled replacement for <select>. Same visual as the inputs; the menu matches the ticker search.
 * options: array of strings or { value, label }.  onChange(value).
 * placeholder: label shown when value matches no option (like an empty first <option>).
 */
export default function Select({ value, onChange, options, placeholder, className = "", size, menuWidth = 0, ariaLabel, id }) {
  const opts = options.map(norm);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const typed = useRef({ s: "", t: 0 });
  const cur = opts.find(o => o.value === value);
  const pos = useMenuPlacement(open, btnRef, menuRef, menuWidth);
  usePopIn(menuRef, pos);
  useDismiss(open, setOpen, [btnRef, menuRef]);

  const openMenu = () => { setHi(Math.max(0, opts.findIndex(o => o.value === value))); setOpen(true); };
  const pick = o => { setOpen(false); btnRef.current?.focus(); if (o.value !== value) onChange(o.value); };

  // Keep the highlighted row in view
  useEffect(() => {
    if (open) menuRef.current?.querySelector(`[data-i="${hi}"]`)?.scrollIntoView({ block: "nearest" });
  }, [hi, open, pos]);

  const onKeyDown = e => {
    const k = e.key;
    if (!open) {
      if (k === "ArrowDown" || k === "ArrowUp" || k === "Enter" || k === " ") { e.preventDefault(); openMenu(); }
      return;
    }
    if (k === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); }
    else if (k === "Tab") setOpen(false);
    else if (k === "ArrowDown") { e.preventDefault(); setHi(h => Math.min(h + 1, opts.length - 1)); }
    else if (k === "ArrowUp") { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
    else if (k === "Home") { e.preventDefault(); setHi(0); }
    else if (k === "End") { e.preventDefault(); setHi(opts.length - 1); }
    else if (k === "Enter" || k === " ") { e.preventDefault(); if (opts[hi]) pick(opts[hi]); }
    else if (k.length === 1) {
      // Type-ahead: jump to the first option starting with the typed letters
      const now = Date.now();
      typed.current = { s: (now - typed.current.t < 600 ? typed.current.s : "") + k.toLowerCase(), t: now };
      const i = opts.findIndex(o => String(o.label).toLowerCase().startsWith(typed.current.s));
      if (i >= 0) setHi(i);
    }
  };

  return (
    <>
      <button type="button" ref={btnRef} id={id}
        className={"sel" + (size ? " sel-" + size : "") + (open ? " open" : "") + (cur ? "" : " sel-empty") + (className ? " " + className : "")}
        aria-haspopup="listbox" aria-expanded={open} aria-label={ariaLabel}
        onClick={() => (open ? setOpen(false) : openMenu())} onKeyDown={onKeyDown}>
        <span className="sel-label">{cur ? cur.label : placeholder ?? ""}</span>
        <Chevrons />
      </button>
      {open && createPortal(
        <div ref={menuRef} className="sel-menu" role="listbox"
          style={{ left: pos?.left ?? -9999, top: pos?.top ?? (pos ? undefined : -9999), bottom: pos?.bottom,
            minWidth: pos?.w, maxHeight: pos?.maxH, transformOrigin: pos?.up ? "bottom left" : "top left" }}>
          {opts.map((o, i) => (
            <div key={o.value} data-i={i} role="option" aria-selected={o.value === value}
              className={"sel-item" + (i === hi ? " hi" : "") + (o.value === value ? " on" : "")}
              onMouseEnter={() => setHi(i)} onMouseDown={e => { e.preventDefault(); pick(o); }}>
              <Check /><span>{o.label}</span>
            </div>
          ))}
          {!opts.length && <div className="ts-empty">No options</div>}
        </div>,
        document.body
      )}
    </>
  );
}

/**
 * Text input with app-styled suggestions (replaces <input list> + <datalist>).
 * Free text is allowed; suggestions are filtered by what is typed.
 */
export function SuggestInput({ value, onChange, suggestions = [], placeholder, type = "text", ...rest }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const inRef = useRef(null);
  const menuRef = useRef(null);
  const q = String(value || "").trim().toUpperCase();
  const items = suggestions.filter(s => !q || (s.toUpperCase().includes(q) && s.toUpperCase() !== q)).slice(0, 8);
  const show = open && items.length > 0;
  const pos = useMenuPlacement(show, inRef, menuRef, 160);
  usePopIn(menuRef, pos);
  useDismiss(show, setOpen, [inRef, menuRef]);

  const pick = s => { onChange(s); setOpen(false); };
  const onKeyDown = e => {
    if (!show) { if (e.key === "ArrowDown") setOpen(true); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setHi(h => Math.min(h + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
    else if (e.key === "Enter" && hi >= 0) { e.preventDefault(); pick(items[hi]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); }
  };

  return (
    <>
      <input ref={inRef} type={type} value={value} placeholder={placeholder} autoComplete="off" spellCheck={false}
        role="combobox" aria-expanded={show} aria-autocomplete="list" {...rest}
        onChange={e => { onChange(e.target.value); setOpen(true); setHi(-1); }}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown} />
      {show && createPortal(
        <div ref={menuRef} className="sel-menu" role="listbox"
          style={{ left: pos?.left ?? -9999, top: pos?.top ?? (pos ? undefined : -9999), bottom: pos?.bottom,
            minWidth: pos?.w, maxHeight: pos?.maxH }}>
          {items.map((s, i) => (
            <div key={s} role="option" aria-selected={i === hi} className={"sel-item sel-plain" + (i === hi ? " hi" : "")}
              onMouseEnter={() => setHi(i)} onMouseDown={e => { e.preventDefault(); pick(s); }}>
              <span>{s}</span>
            </div>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}
