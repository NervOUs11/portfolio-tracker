import { useEffect, useId, useMemo, useRef, useState } from "react";
import * as api from "../lib/api.js";
import { fmtMoney, fmtPct, fmtSh, fmtSigned, holdingValue, loadPref, plClass, savePref } from "../lib/portfolio.js";
import { ASSET_TYPES, assetLabel, CURRENCIES, ccySym } from "../lib/assets.js";
import { CASH_ID, cashRows, cashSym, fmtCash, oneValue, shareText } from "../lib/wallet.js";
import { useChartStyle } from "../lib/chartStyle.js";
import SeriesShape from "./SeriesShape.jsx";
import { cleanPack, machinePage, PACK_COLORS, packColors, packLabel, packOf, PATTERNS, returnPct, SHAPES, SORTS, stock, TEXT_MAX } from "../lib/vending.js";

const FONTS = "https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=DotGothic16&display=swap"; // sign and packs, LED
const CASH = CASH_ID, MAX_COINS = 4;
const iso = d => d.toISOString().slice(0, 10);
const keyOf = p => p.ticker.toUpperCase(); // in the saved looks

/** A pack in a 70 × 104 box. `look` is what the user changed on it (lib/vending.js); the rest comes from its type and colors [pack, label, text]. */
export function PackArt({ type, colors, look, label, ghost }) {
  const k = packOf(look?.shape || type || "stock"), clip = "pk" + useId().replace(/[^a-z0-9]/gi, "");
  if (ghost) return <path d={k.shape} fill="none" stroke="#5B6B78" strokeWidth="4" strokeDasharray="10 7" />;
  const color = look?.can || colors[0], band = look?.label || colors[1], ink = look?.ink || colors[2], pattern = PATTERNS[look?.pattern];
  const { lines, size } = packLabel(look?.text || label, k.labelW);
  return (
    <>
      <path d={k.shape} fill={color} />
      {pattern && <><clipPath id={clip}><path d={k.shape} /></clipPath>
        <g clipPath={`url(#${clip})`}><path d={pattern.d} fill="none" stroke={band} strokeWidth={pattern.width} strokeLinecap="round" opacity=".6" /></g></>}
      <path d={k.cap} fill={k.capColor} /><path d={k.band} fill={band} />
      <path d={k.shine} fill="#fff" opacity=".38" /><path d={k.shade} fill="#000" opacity=".16" />
      {lines.map((l, i) => (
        <text key={i} x="35" y={k.labelY + size * (0.36 + (i - (lines.length - 1) / 2) * 1.12)} textAnchor="middle" fontSize={size} fill={ink}>{l}</text>
      ))}
    </>
  );
}
const Pack = ({ p, colors, look }) => (
  <svg className="vm-pack" viewBox="0 0 70 104" aria-hidden="true"><PackArt type={p.assetType} colors={colors.get(p.ticker)} look={look} label={p.ticker} /></svg>
);

const SAMPLE = [["AAPL", "stock"], ["VOO", "etf"], ["K-US", "fund"], ["BTC", "crypto"]].map(([ticker, assetType]) => ({ ticker, assetType }));
const SAMPLE_COLORS = packColors(SAMPLE.map(p => p.ticker));
/** One pack of each kind, for the switch in Settings. */
export const SamplePacks = () => <span className="vm-sample">{SAMPLE.map(p => <Pack key={p.ticker} p={p} colors={SAMPLE_COLORS} />)}</span>;

/** Close of the last year, in the holding's own currency and the chart style from Settings. Nothing is drawn while it loads or without a history. */
function Spark({ symbol, up }) {
  const [hist, setHist] = useState(null);
  useEffect(() => {
    let cancelled = false;
    setHist(null);
    api.fetchHistory(symbol, iso(new Date(Date.now() - 366 * 864e5)))
      .then(h => { if (!cancelled) setHist((h.series || []).map(x => x.close).filter(v => v != null)); }).catch(() => {});
    return () => { cancelled = true; };
  }, [symbol]);
  // Drawn at its real size, so the squares of the pixel style stay square
  const box = useRef(null), styleId = useChartStyle();
  const [{ w, h }, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const pts = useMemo(() => {
    if (!hist || hist.length < 2 || !w || !h) return null;
    const lo = Math.min(...hist), hi = Math.max(...hist), range = hi - lo || 1;
    return hist.map((v, i) => [3 + i / (hist.length - 1) * (w - 6), h - 6 - (v - lo) / range * (h - 12)]);
  }, [hist, w, h]);
  return (
    <div ref={box} className={"vm-spark " + (up ? "pos" : "neg")}>
      <svg role="img" aria-label={pts ? "Price over the past year" : "No price history yet"}>
        {pts && ["back", "front"].map(part => <SeriesShape key={part} part={part} styleId={styleId} pts={pts} y0={h} color="currentColor" width={2} scale={0.8} />)}
      </svg>
    </div>
  );
}

/** The holding that was picked. */
function Picked({ p, total, base, onOpen, onEdit }) {
  const pct = returnPct(p), pl = p.hasCur ? p.curValue - p.cost : null, money = v => fmtMoney(v, base);
  const rows = [
    ["Current value", p.hasCur ? money(p.curValue) : "–"], ["Unrealized P/L", pl == null ? "–" : fmtSigned(pl, base), plClass(pl)],
    ["Return", fmtPct(pct), plClass(pct)], ["Invested", money(p.cost)],
    ["Avg cost / unit", money(p.shares ? p.cost / p.shares : null)], ["Units", fmtSh(p.shares, p.assetType)],
    ["Share of holdings", total > 0 ? (holdingValue(p) / total * 100).toFixed(1) + "%" : "–"],
  ];
  return (
    <div className="vm-picked">
      <div className="vm-picked-head">
        <h3 title={p.ticker}>{p.ticker}</h3><span className="muted">{assetLabel(p.assetType)}</span>
        {p.live && <div className="vm-price"><b>{fmtMoney(p.livePrice, p.quoteCcy)}</b><span className={plClass(p.liveChangePct)}>{fmtPct(p.liveChangePct)} today</span></div>}
      </div>
      <Spark symbol={p.symbol} up={!(pl < 0)} />
      <dl>{rows.map(([k, v, cls]) => <div key={k}><dt>{k}</dt><dd className={cls}>{v}</dd></div>)}</dl>
      <div className="vm-actions">
        <button type="button" className="btn-secondary" onClick={onEdit}>Customize pack</button>
        <button type="button" className="btn-primary" onClick={() => onOpen(p.ticker, p.assetType)}>Open details</button>
      </div>
    </div>
  );
}

const COLOR_PARTS = [["can", "Pack"], ["label", "Label"], ["ink", "Text"]];

/** Changes the look of one pack. Every change is on the machine and saved at once; `Undo` goes back to how it was when this opened. */
function PackEditor({ p, colors, packs, onChange, failed, onDone }) {
  const look = packs[keyOf(p)] || {}, [before] = useState(packs[keyOf(p)] || null);
  const auto = colors.get(p.ticker), now = { can: look.can || auto[0], label: look.label || auto[1], ink: look.ink || auto[2] };
  const shape = look.shape || p.assetType || "stock", [text, setText] = useState(look.text || "");
  const put = next => onChange({ [keyOf(p)]: cleanPack(next) });
  const set = patch => put({ ...look, ...patch });
  const all = next => { put(next); setText(next?.text || ""); };
  const others = Object.entries(packs).filter(([t]) => t !== keyOf(p));
  const seg = (on, label, pick) => <button key={label} type="button" className={"cr-btn" + (on ? " active" : "")} aria-pressed={on} onClick={pick}>{label}</button>;
  return (
    <div className="vm-picked vm-edit">
      <div className="vm-edit-head">
        <Pack p={p} colors={colors} look={look} />
        <div>
          <h3 title={p.ticker}>{p.ticker}</h3>
          <label className="vm-edit-text"><span>Text or emoji on the label</span>
            <input value={text} maxLength={TEXT_MAX * 2} placeholder={p.ticker} onChange={e => { setText(e.target.value); set({ text: e.target.value }); }} /></label>
        </div>
      </div>
      <div role="group" aria-label="Colors"><span className="vm-edit-name">Colors</span>
        <div className="vm-swatches">
          {PACK_COLORS.map(([can, label, ink], i) => {
            const on = can === now.can && label === now.label && ink === now.ink;
            return <button key={can} type="button" aria-pressed={on} aria-label={`Color set ${i + 1}`} style={{ background: `linear-gradient(${can} 0 34%, ${label} 34% 66%, ${can} 66%)` }} onClick={() => set({ can, label, ink })} />;
          })}
        </div>
        <div className="vm-edit-colors">{COLOR_PARTS.map(([k, l]) => <label key={k}><input type="color" value={now[k]} onChange={e => set({ [k]: e.target.value })} />{l}</label>)}</div>
      </div>
      <div role="group" aria-label="Pattern"><span className="vm-edit-name">Pattern</span>
        <div className="chart-range seg-sm">{seg(!look.pattern, "None", () => set({ pattern: null }))}{Object.entries(PATTERNS).map(([k, v]) => seg(look.pattern === k, v.name, () => set({ pattern: k })))}</div>
      </div>
      <div role="group" aria-label="Shape"><span className="vm-edit-name">Shape: {SHAPES.find(([k]) => k === shape)?.[1]}</span>
        <div className="vm-shapes">
          {SHAPES.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={shape === k} aria-label={l} title={l} onClick={() => set({ shape: k === (p.assetType || "stock") ? null : k })}>
              <Pack p={p} colors={colors} look={{ ...look, shape: k }} />
            </button>
          ))}
        </div>
      </div>
      {others.length > 0 && (
        <div role="group" aria-label="Your other designs"><span className="vm-edit-name">Your other designs</span>
          <div className="vm-edit-others">
            {others.map(([t, o]) => ( // its text stays behind: that names the other holding
              <button key={t} type="button" title={`Use the design of ${t}`} aria-label={`Use the design of ${t}`} onClick={() => put({ ...o, text: look.text })}>
                <Pack p={{ ticker: t, assetType: p.assetType }} colors={colors.has(t) ? colors : packColors([t])} look={o} />
              </button>
            ))}
          </div>
        </div>
      )}
      <p className={"vm-edit-state" + (failed ? " neg" : " muted")} role="status">{failed ? "Could not save. Is the app's server running?" : "Changes are saved as you make them."}</p>
      <div className="vm-actions">
        <button type="button" className="btn-secondary" disabled={JSON.stringify(cleanPack(look)) === JSON.stringify(before)} onClick={() => all(before)}>Undo</button>
        <button type="button" className="btn-secondary" disabled={!packs[keyOf(p)]} onClick={() => all(null)}>Original look</button>
        <button type="button" className="btn-primary" onClick={onDone}>Done</button>
      </div>
    </div>
  );
}

/** The cash, picked from the change tray (or the chips on the poker table). */
export function PickedCash({ cash, cv, total }) {
  const rows = cashRows(cash.balances), given = shareText(cash.share), all = total + cash.total;
  return (
    <div className="vm-picked">
      <div className="vm-picked-head">
        <h3>Cash</h3><span className="muted">{given || (cash.share === null ? "The whole cash wallet" : "No share of the cash wallet")}</span>
        <div className="vm-price"><b>{fmtMoney(cash.total, cv.base)}</b></div>
      </div>
      <dl>
        {rows.map(([c, v]) => (
          <div key={c}><dt>{c}</dt><dd>{fmtCash(v, c)}{c !== cv.base && cash.rates[c] != null && <small className="muted"> ≈ {fmtMoney(oneValue(c, v, cash.rates, cv), cv.base)}</small>}</dd></div>
        ))}
        <div><dt>Share of holdings and cash</dt><dd>{all > 0 ? (cash.total / all * 100).toFixed(1) + "%" : "–"}</dd></div>
      </dl>
      <button type="button" className="btn-primary" onClick={cash.onOpen}>Edit in Cash</button>
    </div>
  );
}

/**
 * The holdings as a Japanese drinks machine (Jihanki, an extra on top of any theme). Packs: can = stock, bottle = ETF, carton = Thai fund, slim can = crypto.
 * The strip under each says hot (worth more than it cost) or cold. Picking one drops it into the tray and shows it on the left,
 * under the filter, the order and the pages: a real machine has none of those on it.
 * The change tray holds the cash: one coin per currency. `cash`: { balances, share, total, rates, onOpen }, `total` in the shown currency.
 * `packs`: { TICKER: look } for the packs the user changed; onPacks({ TICKER: look or null }) saves.
 */
export default function VendingMachine({ holdings, cv, onBase, onOpenTicker, cash, packs, onPacks, packsFailed }) {
  useEffect(() => { // once; the link stays for the next visit
    if (document.querySelector(`link[href="${FONTS}"]`)) return;
    document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: FONTS }));
  }, []);
  const [sort, setSortState] = useState(() => { const s = loadPref("vendingSort", "value"); return SORTS.some(([k]) => k === s) ? s : "value"; });
  const [type, setTypeState] = useState("all");
  const [wanted, setPage] = useState(0);
  const [picked, setPicked] = useState({ symbol: null, count: 0 });
  const [cashOn, setCashOn] = useState(false); // the cash is picked; the last pack stays in its tray
  const [hover, setHover] = useState(null);
  const [editing, setEditing] = useState(false);
  const setSort = s => { setSortState(s); savePref("vendingSort", s); setPage(0); };
  const setType = t => { setTypeState(t); setPage(0); };

  const types = ASSET_TYPES.filter(t => holdings.some(p => (p.assetType || "stock") === t.id));
  const shown = type !== "all" && !types.some(t => t.id === type) ? "all" : type; // the last one of a type was sold
  const list = useMemo(() => stock(holdings, shown, sort), [holdings, shown, sort]);
  const tickers = holdings.map(x => x.ticker).join("\n"), colors = useMemo(() => packColors(tickers.split("\n")), [tickers]);
  const { slots, page, pages } = machinePage(list, wanted);
  const base = cv.base, total = holdings.reduce((s, p) => s + holdingValue(p), 0);
  const cost = holdings.reduce((s, p) => s + p.cost, 0);
  const p = holdings.find(x => x.symbol === picked.symbol) || list[0];
  const over = holdings.find(x => x.symbol === hover);

  // The LED font has no ฿
  const led = v => (base === "THB" ? "THB " : "$") + Math.round(v).toLocaleString("en-US");
  const coins = cashRows(cash.balances), showCash = cashOn || !p;
  const screen = hover === CASH ? `CASH ${led(cash.total)}` : over ? `${over.ticker} ${led(holdingValue(over))} ${fmtPct(returnPct(over))}`
    : holdings.length ? `TOTAL ${led(total)} ${fmtPct(cost ? (total - cost) / cost * 100 : null)}` : "いらっしゃいませ";
  const keys = [["all", "All"], ...ASSET_TYPES.map(t => [t.id, t.label, !types.includes(t)])];
  const seg = (value, on, set, off) => ({ type: "button", className: "cr-btn" + (on === value ? " active" : ""), "aria-pressed": on === value, disabled: off, onClick: () => set(value) });

  return (
    <div className="vm">
      <div className="vm-grid">
        <div className="vm-side">
          <div className="vm-tools">
            <div className="chart-range seg-sm" role="group" aria-label="Show">{keys.map(([k, l, none]) => <button key={k} {...seg(k, shown, setType, none)}>{l}</button>)}</div>
            <div className="chart-range seg-sm" role="group" aria-label="Sort by">{SORTS.map(([k, l]) => <button key={k} {...seg(k, sort, setSort)}>{l}</button>)}</div>
            <div className="chart-range seg-sm vm-pager" role="group" aria-label="Page">
              <button type="button" className="cr-btn" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</button>
              <span aria-live="polite">{page + 1} / {pages}</span>
              <button type="button" className="cr-btn" aria-label="Next page" disabled={page === pages - 1} onClick={() => setPage(page + 1)}>›</button>
            </div>
          </div>
          {showCash ? <PickedCash cash={cash} cv={cv} total={total} />
            : editing ? <PackEditor key={p.symbol} p={p} colors={colors} packs={packs} onChange={onPacks} failed={packsFailed} onDone={() => setEditing(false)} />
            : <Picked p={p} total={total} base={base} onOpen={onOpenTicker} onEdit={() => { setPicked(s => ({ ...s, symbol: p.symbol })); setEditing(true); }} />}
        </div>
        <div className="vm-wall">
          <div className="vm-body">
            <div className="vm-window">
              <div className="vm-lamp" />
              <div className="vm-shelves">
                {slots.map((x, i) => {
                  if (!x) return <div key={i} className="vm-slot empty"><span className="vm-strip">Empty</span><span className="vm-push" /></div>;
                  const pct = returnPct(x), temp = pct == null ? "" : pct >= 0 ? "hot" : "cold";
                  return (
                    <button key={x.symbol} type="button" className="vm-slot" aria-pressed={!showCash && x === p} aria-label={`${x.ticker}, ${pct == null ? "no price" : fmtPct(pct)}`} title={x.ticker}
                      onClick={() => { setPicked(s => ({ symbol: x.symbol, count: s.count + 1 })); setCashOn(false); }}
                      onMouseEnter={() => setHover(x.symbol)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(x.symbol)} onBlur={() => setHover(null)}>
                      <Pack p={x} colors={colors} look={packs[keyOf(x)]} />
                      <span className={"vm-strip " + temp}>{temp === "hot" ? "あったかい" : temp === "cold" ? "つめたい" : "No price"}</span>
                      <span className="vm-push">{pct == null ? "–" : (pct >= 0 ? "▲" : "▼") + Math.abs(pct).toFixed(1) + "%"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="vm-deck">
              <div className="vm-poster" aria-hidden="true"><b>自販株</b><span>24時間営業</span></div>
              <div className="vm-money">
                <div className="vm-led"><span>{screen}</span></div>
                <div className="vm-bill" aria-hidden="true"><i />お札</div>
                <div className="vm-coins" role="group" aria-label="Currency">
                  <i aria-hidden="true" />
                  {CURRENCIES.map(c => <button key={c} type="button" className={"vm-coin " + c} aria-pressed={base === c} aria-label={"Show in " + c} title={"Show in " + c} onClick={() => onBase(c)}>{ccySym(c)}</button>)}
                </div>
              </div>
            </div>
            <div className="vm-base">
              <div className="vm-tray" aria-hidden="true"><span>とりだしぐち</span>{p && <div key={picked.count + p.symbol} className={picked.count ? "drop" : undefined}><Pack p={p} colors={colors} look={packs[keyOf(p)]} /></div>}</div>
              <button type="button" className="vm-change" aria-pressed={showCash} aria-label={`Cash, ${fmtMoney(cash.total, base)}`} title="Cash" onClick={() => { setCashOn(true); setEditing(false); }}
                onMouseEnter={() => setHover(CASH)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(CASH)} onBlur={() => setHover(null)}>
                <span className="vm-change-lip">おつり</span>
                <span className="vm-change-coins" key={cashOn ? "picked" : "rest"}>
                  {coins.slice(0, MAX_COINS).map(([c], i) => <i key={c} className={c} style={{ "--i": i }}>{cashSym(c).trim()}</i>)}
                  {coins.length > MAX_COINS && <b>+{coins.length - MAX_COINS}</b>}
                </span>
                <span className="vm-change-sum">{coins.length ? fmtMoney(cash.total, base) : "No cash"}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      <p className="vm-note"><span><i className="hot">あったかい</i> hot: worth more than it cost</span><span><i className="cold">つめたい</i> cold: worth less</span></p>
    </div>
  );
}
