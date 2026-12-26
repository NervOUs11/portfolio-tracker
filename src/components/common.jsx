import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { animate } from "animejs";
import { useCountUp, REDUCED_MOTION } from "../hooks/anime.js";

// ---------- Icons (SF-symbol-like line icons) ----------
const Svg = ({ children, className = "sf", sw = 1.8 }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const Icon = {
  logo: () => <Svg><path d="M3 17l5-5 4 4 8-8" /><path d="M15 8h5v5" /></Svg>,
  activity: () => <Svg><rect x="3" y="4" width="18" height="17" rx="3" /><path d="M3 9h18M8 2v4M16 2v4" /></Svg>,
  holdings: () => <Svg><path d="M12 3a9 9 0 1 0 9 9h-9z" /><path d="M15 3.5A9 9 0 0 1 20.5 9H15z" /></Svg>,
  performance: () => <Svg><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></Svg>,
  risk: () => <Svg><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z" /><path d="M8 13l2.5-2.5 2 2L16 9" /></Svg>,
  simulate: () => <Svg><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></Svg>,
  settings: () => <Svg><path d="M5 3v3M5 10v11M12 3v12M12 19v2M19 3v9M19 16v5" /><circle cx="5" cy="8" r="2" /><circle cx="12" cy="17" r="2" /><circle cx="19" cy="14" r="2" /></Svg>,
  goal: () => <Svg><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" /></Svg>,
  plus: () => <Svg><path d="M12 5v14M5 12h14" /></Svg>,
  refresh: () => <Svg><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></Svg>,
  upload: () => <Svg><path d="M12 15V3M7 8l5-5 5 5" /><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" /></Svg>,
  sortUp: () => <Svg className="ln-icon icon-sort" sw={2}><path d="M6 15l6-6 6 6" /></Svg>,
  sortDown: () => <Svg className="ln-icon icon-sort" sw={2}><path d="M6 9l6 6 6-6" /></Svg>,
  edit: () => <Svg className="ln-icon icon-edit" sw={2}><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></Svg>,
  del: () => <Svg className="ln-icon icon-del" sw={2}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></Svg>,
  dividends: () => <Svg><circle cx="12" cy="12" r="9" /><path d="M15 9.2c-.6-.9-1.7-1.4-3-1.4-1.7 0-3 .9-3 2.1 0 2.9 6 1.6 6 4.4 0 1.2-1.3 2.1-3 2.1-1.4 0-2.6-.6-3.1-1.6M12 6v1.8M12 16.4V18" /></Svg>,
  info: () => <Svg className="ln-icon icon-info" sw={2}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.6v.1" /></Svg>,
  book: () => <Svg className="ln-icon icon-book" sw={1.9}><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19V5M8 7h7" /></Svg>,
  close: () => <Svg className="ln-icon icon-close" sw={2}><path d="M6 6l12 12M18 6L6 18" /></Svg>,
  figures: () => <Svg><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 10h18M10 10v10" /></Svg>,
  news: () => <Svg><path d="M4 5h13v14H6a2 2 0 0 1-2-2z" /><path d="M17 9h3v8a2 2 0 0 1-2 2h-1M7.5 9h6M7.5 12.5h6M7.5 16h4" /></Svg>,
  compare: () => <Svg><rect x="3" y="4" width="7" height="16" rx="2" /><rect x="14" y="4" width="7" height="16" rx="2" /></Svg>,
  watchlist: () => <Svg><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></Svg>,
  lock: () => <Svg className="ln-icon" sw={2}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></Svg>,
  unlock: () => <Svg className="ln-icon" sw={2}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.6-1.8" /></Svg>,
  download: () => <Svg className="ln-icon" sw={2}><path d="M12 4v11M7 10l5 5 5-5" /><path d="M5 19h14" /></Svg>,
  backup: () => <Svg><path d="M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z" /><path d="M4 7v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></Svg>,
  chevLeft:() => <Svg className="ln-icon" sw={2.2}><path d="M15 6l-6 6 6 6" /></Svg>,
  chevRight: () => <Svg className="ln-icon" sw={2.2}><path d="M9 6l6 6-6 6" /></Svg>,
};

// ---------- Info popover: explanations live behind a small (i) button ----------
/**
 * Hover shows it, click pins it (click again, Esc or a click elsewhere closes).
 * Portaled to <body> so card overflow / page transforms can't clip it.
 */
export function InfoTip({ children, title, width = 320, label = "What is this?" }) {
  const btn = useRef(null);
  const pop = useRef(null);
  const [open, setOpen] = useState(null); // null | "hover" | "pin"
  const [pos, setPos] = useState(null);

  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const w = Math.min(width, window.innerWidth - 24);
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - w - 12));
    const below = r.bottom + 8;
    const h = pop.current?.offsetHeight || 160;
    const top = below + h > window.innerHeight - 12 && r.top - h - 8 > 12 ? r.top - h - 8 : below;
    setPos({ left, top, w });
  };
  useLayoutEffect(() => { if (open) place(); }, [open]);
  useEffect(() => {
    if (open !== "pin") return;
    const off = e => { if (!btn.current?.contains(e.target) && !pop.current?.contains(e.target)) setOpen(null); };
    const key = e => { if (e.key === "Escape") setOpen(null); };
    const move = () => setOpen(null);
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", move);
    document.querySelector(".main")?.addEventListener("scroll", move, { passive: true });
    return () => {
      document.removeEventListener("mousedown", off);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", move);
      document.querySelector(".main")?.removeEventListener("scroll", move);
    };
  }, [open]);

  return (
    <>
      <button type="button" ref={btn} className={"info-btn" + (open ? " on" : "")} aria-label={label}
        aria-expanded={!!open}
        onMouseEnter={() => setOpen(o => o || "hover")}
        onMouseLeave={() => setOpen(o => (o === "hover" ? null : o))}
        onClick={e => { e.stopPropagation(); setOpen(o => (o === "pin" ? null : "pin")); }}>
        <Icon.info />
      </button>
      {open && createPortal(
        <div ref={pop} className="info-pop" role="tooltip"
          style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: pos?.w ?? width }}>
          {title && <div className="info-pop-title">{title}</div>}
          <div className="info-pop-body">{children}</div>
        </div>,
        document.body
      )}
    </>
  );
}

/** Section heading with an optional (i) and right-side controls. */
export function SectionHead({ title, info, infoTitle, children, sub }) {
  return (
    <div className="sec-head">
      <div className="sec-title">
        <h2>{title}</h2>
        {info && <InfoTip title={infoTitle || title}>{info}</InfoTip>}
        {sub && <span className="sec-sub">{sub}</span>}
      </div>
      {children && <div className="sec-tools">{children}</div>}
    </div>
  );
}

const PAGE_VIEWS = [["mine", "My portfolio"], ["vs", "Vs VOO / QQQ"]];
/** Switch between a page's two views: the portfolio itself, or it against the benchmarks ("mine" | "vs"). */
export function ViewTabs({ value, onChange, label }) {
  return (
    <div className="chart-range" role="tablist" aria-label={label}>
      {PAGE_VIEWS.map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k}
          className={"cr-btn" + (value === k ? " active" : "")} onClick={() => onChange(k)}>{l}</button>
      ))}
    </div>
  );
}

/** Slide-over panel from the right (the long-form guide). Render only while open. */
export function Drawer({ title, onClose, children, className = "" }) {
  useEffect(() => {
    const key = e => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);
  return createPortal(
    <div className="drawer-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className={"drawer " + className} role="dialog" aria-modal="true" aria-label={title}>
        <div className="drawer-head">
          <h3>{title}</h3>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="Close"><Icon.close /></button>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>,
    document.body
  );
}

/** Number that counts from its previous value to the new one (anime.js). */
export function CountUp({ value, format, className, as: Tag = "span" }) {
  const ref = useRef(null);
  useCountUp(ref, value, format);
  return <Tag ref={ref} className={className} />;
}

/** Summary card. `value` + `format` → animated; `text` → static. */
export function Card({ label, value, format, text, cls = "", delta, deltaCls = "", info, infoTitle }) {
  return (
    <div className="card">
      <div className="label">{label}{info && <InfoTip title={infoTitle || label}>{info}</InfoTip>}</div>
      <div className={"value " + cls}>
        {value != null && isFinite(value) ? <CountUp value={value} format={format} /> : (text ?? "–")}
      </div>
      {delta != null && <div className={"delta " + deltaCls}>{delta}</div>}
    </div>
  );
}

/** Button whose label briefly flips to "Saved ✓" / "Failed ✗" after an async action. */
export function SaveButton({ id, label, onSave, className }) {
  const [status, setStatus] = useState(null);
  const click = async () => {
    try { await onSave(); setStatus("Saved ✓"); }
    catch { setStatus("Failed ✗"); }
    setTimeout(() => setStatus(null), 1500);
  };
  return <button id={id} className={className} onClick={click}>{status || label}</button>;
}

export const Hint = ({ children, style }) => (
  <div className="hint" style={{ color: "var(--muted)", fontSize: "calc(13px * var(--fs))", marginTop: 8, ...style }}>{children}</div>
);

// ---------- Shared floating tooltip (one element for heatmap + chart) ----------
function getTip() {
  let tip = document.getElementById("hmTip");
  if (!tip) {
    tip = document.createElement("div");
    tip.id = "hmTip";
    document.body.appendChild(tip);
  }
  return tip;
}
export function showTip(e, html) {
  const tip = getTip();
  tip.innerHTML = html;
  tip.style.display = "block";
  const w = tip.offsetWidth;
  const flip = e.clientX + 14 + w > window.innerWidth - 8; // flip left near the right edge
  tip.style.left = (flip ? e.clientX - 14 - w : e.clientX + 14) + "px";
  tip.style.top = (e.clientY + 14) + "px";
}
export function hideTip() {
  const tip = document.getElementById("hmTip");
  if (tip) tip.style.display = "none";
}

// ---------- Draggable, sortable table headers ----------
/** Column drag-to-reorder. Returns per-column <th> props plus a guard for the click after a drag. */
export function useColumnDrag(order, setOrder) {
  const dragKey = useRef(null);
  const dragging = useRef(false);
  const [over, setOver] = useState(null);
  const thProps = k => ({
    draggable: true,
    onDragStart: e => { dragKey.current = k; dragging.current = true; e.dataTransfer.effectAllowed = "move"; },
    onDragEnd: () => { setTimeout(() => { dragging.current = false; }, 0); setOver(null); },
    onDragOver: e => { e.preventDefault(); if (over !== k) setOver(k); },
    onDragLeave: () => setOver(o => (o === k ? null : o)),
    onDrop: e => {
      e.preventDefault(); setOver(null);
      const from = dragKey.current;
      if (!from || from === k) return;
      const next = order.slice();
      const to = next.indexOf(k); // target's index before removal (same behavior as before)
      next.splice(next.indexOf(from), 1);
      next.splice(to, 0, from);
      setOrder(next);
    },
  });
  return { thProps, over, isDragging: () => dragging.current };
}

/** Sort rows by an accessor; nulls last; strings by localeCompare; Dates/numbers by difference. */
export function sortRows(rows, valueOf, dir) {
  return rows.slice().sort((a, b) => {
    const va = valueOf(a), vb = valueOf(b);
    if (va == null) return 1; if (vb == null) return -1;
    if (va instanceof Date) return (va - vb) * dir;
    if (typeof va === "string") return va.localeCompare(vb) * dir;
    return (va - vb) * dir;
  });
}

// ---------- Modals ----------
// Open modals, innermost last: Esc closes only the top one (e.g. a confirm over the transaction form).
const modalStack = [];

// Where the last click happened: a modal grows out of the button that opened it, and shrinks back into it.
let lastPress = null; // { x, y, t }
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", e => {
    const el = e.target.closest?.("button, [role=button]");
    const r = el?.getBoundingClientRect();
    lastPress = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, t: Date.now() } : { x: e.clientX, y: e.clientY, t: Date.now() };
  }, true);
}
// Origin in the modal's own box: the pressed button if it was just now, else the screen centre (keyboard)
function originFor(modal) {
  modal.style.transform = "none"; // measure the unscaled box (an earlier tween may still be applied)
  const r = modal.getBoundingClientRect();
  modal.style.transform = "";
  const p = lastPress && Date.now() - lastPress.t < 1000 ? lastPress : { x: innerWidth / 2, y: innerHeight / 2 };
  return `${p.x - r.left}px ${p.y - r.top}px`;
}

const OPEN_MS = 460, CLOSE_MS = 240;
function animateOpen(backdrop) {
  const modal = backdrop.firstElementChild;
  modal.style.transformOrigin = originFor(modal);
  animate(backdrop, { opacity: { from: 0, to: 1 }, duration: 260, ease: "outQuad" });
  animate(modal, {
    scale: { from: 0.15, to: 1 }, opacity: { from: 0, to: 1, duration: 200, ease: "outQuad" },
    duration: OPEN_MS, ease: "outBack(1.3)",
  });
}
// The real nodes are already leaving the DOM: animate a copy out over the page, then drop it
function animateClose(backdrop) {
  const ghost = backdrop.cloneNode(true);
  const src = backdrop.querySelectorAll("input, select, textarea"), dst = ghost.querySelectorAll("input, select, textarea");
  src.forEach((el, i) => { dst[i].value = el.value; }); // clones keep attributes, not typed values
  ghost.style.pointerEvents = "none";
  document.body.appendChild(ghost);
  const modal = ghost.firstElementChild;
  modal.style.transformOrigin = "50% 50%";
  animate(ghost, { opacity: { to: 0 }, duration: CLOSE_MS, ease: "inQuad", onComplete: () => ghost.remove() });
  animate(modal, { scale: { from: 1, to: 0.85 }, duration: CLOSE_MS, ease: "inQuad" });
}

/**
 * Centered modal with a dimmed backdrop. Esc or a backdrop click calls onClose.
 * Render it only while open: {open && <Modal … />}
 * Portaled to <body>: animated pages carry transforms, which would trap a position:fixed overlay.
 */
export function Modal({ onClose, className = "", role = "dialog", labelledBy, children }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const backdropRef = useRef(null);
  useLayoutEffect(() => {
    const el = backdropRef.current;
    if (REDUCED_MOTION || !el) return;
    animateOpen(el);
    // Only a real unmount animates out (dev StrictMode re-runs effects with the node still in place)
    return () => queueMicrotask(() => { if (!el.isConnected) animateClose(el); });
  }, []);
  useEffect(() => {
    const token = {};
    modalStack.push(token);
    const onKey = e => {
      if (e.key === "Escape" && modalStack[modalStack.length - 1] === token) { e.stopPropagation(); closeRef.current?.(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      modalStack.splice(modalStack.indexOf(token), 1);
    };
  }, []);
  return createPortal(
    <div className="modal-backdrop" ref={backdropRef} onMouseDown={e => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={"modal " + className} role={role} aria-modal="true" aria-labelledby={labelledBy}>
        {children}
      </div>
    </div>,
    document.body
  );
}

/** Confirm dialog. Enter confirms (the confirm button has focus). danger → red confirm button. */
export function ConfirmDialog({ title, children, confirmLabel = "OK", cancelLabel = "Cancel", danger = false, onConfirm, onCancel }) {
  const okRef = useRef(null);
  useEffect(() => { okRef.current?.focus(); }, []);
  return (
    <Modal onClose={onCancel} role="alertdialog" labelledBy="modalTitle">
      <h3 id="modalTitle">{title}</h3>
      <div className="modal-body">{children}</div>
      <div className="modal-actions">
        <button type="button" className="btn-secondary" onClick={onCancel}>{cancelLabel}</button>
        <button type="button" className={danger ? "btn-danger" : "btn-primary"} ref={okRef} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

/** Dark replacement for window.prompt(): one text field, Enter submits, Esc cancels. */
export function PromptDialog({ title, label, initial = "", placeholder, confirmLabel = "OK", onSubmit, onCancel }) {
  const [value, setValue] = useState(initial);
  const inputRef = useRef(null);
  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, []);
  const submit = e => { e.preventDefault(); if (value.trim()) onSubmit(value.trim()); };
  return (
    <Modal onClose={onCancel} labelledBy="promptTitle">
      <form onSubmit={submit}>
        <h3 id="promptTitle">{title}</h3>
        <label className="modal-field">{label}
          <input ref={inputRef} type="text" value={value} placeholder={placeholder}
            onChange={e => setValue(e.target.value)} />
        </label>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={!value.trim()}>{confirmLabel}</button>
        </div>
      </form>
    </Modal>
  );
}
