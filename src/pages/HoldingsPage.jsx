import { useEffect, useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import {
  fmtUSD, fmtSh, fmtPct, fmtMoney, fmtSigned, plClass, holdingValue, COLORS, CASH_COLOR, UNTAGGED_COLOR,
  parseTags, allTags, setTagsFor, loadPref, savePref, loadColOrder,
} from "../lib/portfolio.js";
import { useAnime, REDUCED_MOTION } from "../hooks/anime.js";
import { Icon, Hint, SectionHead, useColumnDrag, sortRows } from "../components/common.jsx";
import VendingMachine from "../components/VendingMachine.jsx";
import PokerTable from "../components/PokerTable.jsx";
import { packColors } from "../lib/vending.js";
import Donut from "../components/Donut.jsx";
import { exportSvgPng, today, slug } from "../lib/exportImage.js";
import { AssetBadge } from "./ActivityPage.jsx";
import { ASSET_TYPES, assetLabel, assetColor } from "../lib/assets.js";
import { cashRows, fmtCash, oneValue, shareText } from "../lib/wallet.js";

// Persisted "unchecked" set for a pie filter
function useUncheckedSet(key) {
  const [set, setSet] = useState(() => new Set(loadPref(key, [])));
  const toggle = name => setSet(prev => {
    const next = new Set(prev);
    next.has(name) ? next.delete(name) : next.add(name);
    savePref(key, [...next]);
    return next;
  });
  const clear = () => { setSet(new Set()); savePref(key, []); };
  return [set, toggle, clear];
}

export default function HoldingsPage({ active, holdings, special, onBase, packs, onPacks, packsFailed, cashBalances, cashShare, rates, onOpenCash, cv, cashBase, tags, onTagsChange, realized, onOpenTicker, targets, onSaveTargets }) {
  const money = v => fmtMoney(v, cv.base);
  // With an extra on (Settings) the holdings are in the vending machine or on the poker table, or in the plain table; the choice is remembered
  const machine = special === "jihanki", poker = special === "poker";
  const [view, setViewState] = useState(() => (loadPref("holdingsView", "machine") === "table" ? "table" : "machine"));
  const setView = v => { setViewState(v); savePref("holdingsView", v); };
  const inSpecial = (machine || poker) && view === "machine";
  const cash = { balances: cashBalances, share: cashShare, total: cashBase, rates, onOpen: onOpenCash };
  return (
    <>
      <section>
        <SectionHead title="Holdings">
          {(machine || poker) && (
            <div className="chart-range seg-sm" role="group" aria-label="Show holdings as">
              {[["machine", poker ? "Cards" : "Machine"], ["table", "Table"]].map(([k, l]) => (
                <button key={k} type="button" aria-pressed={view === k} className={"cr-btn" + (view === k ? " active" : "")} onClick={() => setView(k)}>{l}</button>
              ))}
            </div>
          )}
        </SectionHead>
        {inSpecial && machine ? <VendingMachine holdings={holdings} cv={cv} onBase={onBase} onOpenTicker={onOpenTicker} packs={packs} onPacks={onPacks} packsFailed={packsFailed} cash={cash} />
          : inSpecial ? <PokerTable holdings={holdings} cv={cv} onBase={onBase} onOpenTicker={onOpenTicker} cash={cash} /> : (
        <div className="panel table-wrap">
          <HoldingsTable holdings={holdings} tags={tags} onTagsChange={onTagsChange} active={active} base={cv.base} onOpenTicker={onOpenTicker} />
          <Hint style={{ fontSize: "calc(12px * var(--fs))", marginTop: 10 }}>
            * Price is in the asset's own currency; every other amount is in {cv.base} — past trades converted at
            their trade-date rate, current value at today's rate (1 USD = {cv.live.toFixed(2)} THB).
            Live prices: Yahoo Finance (stocks, ETFs), Binance / Bitkub (crypto) and Finnomena (Thai fund NAV).
            Drag column headers to reorder — your layout is remembered.
          </Hint>
          <CashPart balances={cashBalances} share={cashShare} rates={rates} cv={cv} cashBase={cashBase} onOpenCash={onOpenCash} />
        </div>
        )}
      </section>

      <section>
        <AllocationCube machine={machine} poker={poker} packs={packs} holdings={holdings} tags={tags} cashBase={cashBase} active={active} money={money}
          targets={targets} onSaveTargets={onSaveTargets} />
      </section>

      <section>
        <RealizedPanel realized={realized} base={cv.base} onOpenTicker={onOpenTicker} />
      </section>

    </>
  );
}

// ---------- Holdings table (sortable, reorderable columns, inline tags) ----------
const HOLDING_COLS = {
  ticker:   { label: "Ticker", left: true, sort: p => p.ticker },
  type:     { label: "Type", left: true, sort: p => assetLabel(p.assetType) },
  price:    { label: "Price", sort: p => p.livePrice ?? null },
  shares:   { label: "Units", sort: p => p.shares },
  curValue: { label: "Current value*", sort: p => p.hasCur ? p.curValue : null },
  avgCost:  { label: "Avg invested/unit", sort: p => p.shares ? p.cost / p.shares : null },
  cost:     { label: "Invested", sort: p => p.cost },
  pl:       { label: "Unrealized P/L", sort: p => p.hasCur ? p.curValue - p.cost : null },
  plPct:    { label: "P/L %", sort: p => (p.hasCur && p.cost) ? (p.curValue - p.cost) / p.cost * 100 : null },
  tags:     { label: "Tags", left: true },
};
const DEFAULT_COL_ORDER = ["ticker", "type", "price", "shares", "curValue", "avgCost", "cost", "pl", "plPct", "tags"];

function HoldingCell({ k, p, tags, onTagsChange, base, onOpenTicker }) {
  const pl = p.hasCur ? p.curValue - p.cost : null;
  switch (k) {
    case "ticker": return <td className="ticker left"><button type="button" className="ticker-link" onClick={() => onOpenTicker?.(p.ticker, p.assetType)}>{p.ticker}</button></td>;
    case "type": return <td className="left"><AssetBadge type={p.assetType} /></td>;
    case "price": return <td>{p.live
      ? <>{fmtMoney(p.livePrice, p.quoteCcy)} <span className={plClass(p.liveChangePct)} style={{ fontSize: "calc(11px * var(--fs))" }}>{fmtPct(p.liveChangePct)}</span></>
      : "–"}</td>;
    case "shares": return <td>{fmtSh(p.shares, p.assetType)}</td>;
    case "curValue": return <td>{p.hasCur ? fmtMoney(p.curValue, base) : "–"}</td>;
    case "avgCost": return <td>{fmtMoney(p.shares ? p.cost / p.shares : null, base)}</td>;
    case "cost": return <td>{fmtMoney(p.cost, base)}</td>;
    case "pl": return <td className={plClass(pl)}>{pl == null ? "–" : fmtSigned(pl, base)}</td>;
    case "plPct": {
      const pct = pl != null && p.cost ? pl / p.cost * 100 : null;
      return <td className={plClass(pct)}>{fmtPct(pct)}</td>;
    }
    case "tags": return <TagsCell ticker={p.ticker} tags={tags} onTagsChange={onTagsChange} />;
    default: return <td />;
  }
}

function TagsCell({ ticker, tags, onTagsChange }) {
  const list = parseTags(tags[ticker]);
  const commit = next => onTagsChange(setTagsFor(tags, ticker, next));
  return (
    <td className="left tags-cell">
      {list.map(t => (
        <span key={t} className="tag-chip">
          <span className="tag-text" contentEditable suppressContentEditableWarning spellCheck={false}
            onKeyDown={e => {
              if (e.key === "Escape") { e.currentTarget.textContent = t; e.currentTarget.blur(); }
              else if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
            }}
            onBlur={e => {
              const nt = e.currentTarget.textContent.trim();
              if (nt !== t) commit(list.map(x => (x === t ? nt : x)));
            }}>{t}</span>
          <button className="tag-del" title="Delete tag" onClick={() => commit(list.filter(x => x !== t))}>×</button>
        </span>
      ))}
      <input className="tag-add" placeholder="+ tag" onKeyDown={e => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const val = e.currentTarget.value.trim();
        if (!val) return;
        e.currentTarget.value = "";
        commit([...list, ...val.split(",")]);
      }} />
    </td>
  );
}

const TABLE_ROWS = 8; // more holdings than this scroll inside the table

function HoldingsTable({ holdings, tags, onTagsChange, active, base, onOpenTicker }) {
  const [order, setOrderState] = useState(() => loadColOrder("holdingsColOrder", DEFAULT_COL_ORDER));
  const setOrder = o => { setOrderState(o); savePref("holdingsColOrder", o); };
  const { thProps, over, isDragging } = useColumnDrag(order, setOrder);
  const [sort, setSort] = useState({ k: null, dir: 1 });

  const rows = useMemo(() => {
    if (!sort.k) return holdings;
    const f = sort.k === "tags" ? (p => (tags[p.ticker] || "").toLowerCase()) : HOLDING_COLS[sort.k].sort;
    return sortRows(holdings, f, sort.dir);
  }, [holdings, sort, tags]);

  const ref = useRef(null);
  const sig = rows.map(r => r.symbol).join(",");
  useAnime(ref, () => {
    animate("tbody tr", { opacity: { from: 0, to: 1 }, x: { from: -10, to: 0 }, duration: 420, ease: "outQuart", delay: stagger(35) });
  }, [sig], active);

  // The height of the header and the first rows, measured: it follows the text size and tags that wrap
  const boxRef = useRef(null);
  const scrolls = rows.length > TABLE_ROWS;
  const [maxH, setMaxH] = useState(null);
  useEffect(() => {
    if (!scrolls) return;
    const measure = () => {
      const h = [...ref.current.rows].slice(0, TABLE_ROWS + 1).reduce((s, r) => s + r.getBoundingClientRect().height, 0);
      const bar = boxRef.current.offsetHeight - boxRef.current.clientHeight; // a sideways scrollbar, on narrow screens
      if (h) setMaxH(Math.ceil(h + bar)); // 0 while the page is hidden
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(ref.current);
    ro.observe(boxRef.current);
    return () => ro.disconnect();
  }, [scrolls, sig]);

  const clickHeader = k => {
    if (isDragging()) return;
    setSort(s => (s.k === k ? { k, dir: -s.dir } : { k, dir: 1 }));
  };

  return (
    <div ref={boxRef} className={scrolls ? "hold-scroll" : undefined} style={scrolls && maxH ? { maxHeight: maxH } : undefined}
      tabIndex={scrolls ? 0 : undefined} role={scrolls ? "region" : undefined} aria-label={scrolls ? "Holdings table" : undefined}>
      <table id="holdingsTable" ref={ref}>
        <thead>
          <tr>
            {order.map(k => (
              <th key={k} {...thProps(k)} onClick={() => clickHeader(k)}
                className={(HOLDING_COLS[k].left ? "left" : "") + (over === k ? " drag-over" : "")}
                title="Click to sort · drag to reorder">
                {HOLDING_COLS[k].label}{sort.k === k && (sort.dir === 1 ? <Icon.sortUp /> : <Icon.sortDown />)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? rows.map(p => (
            <tr key={p.symbol}>
              {order.map(k => <HoldingCell key={k} k={k} p={p} tags={tags} onTagsChange={onTagsChange} base={base} onOpenTicker={onOpenTicker} />)}
            </tr>
          )) : <tr><td colSpan={order.length} className="empty">No open positions</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// ---------- Cash: this portfolio's share of the cash wallet (Main: the whole wallet) ----------
function CashPart({ balances, share, rates, cv, cashBase, onOpenCash }) {
  const rows = cashRows(balances), given = shareText(share);
  return (
    <div className="hold-cash">
      <h3>Cash</h3>
      {rows.length ? (
        <div className="cash-chips">
          {rows.map(([c, v]) => (
            <div key={c} className="cash-chip">
              <div className="cash-chip-ccy">{c}</div>
              <div className="cash-chip-amt">{fmtCash(v, c)}</div>
              {c !== cv.base && rates[c] != null && <div className="cash-chip-val">≈ {fmtMoney(oneValue(c, v, rates, cv), cv.base)}</div>}
            </div>
          ))}
          <div className="cash-chip cash-chip-total">
            <div className="cash-chip-ccy">Total</div>
            <div className="cash-chip-amt">{fmtMoney(cashBase, cv.base)}</div>
          </div>
        </div>
      ) : <div className="ir-muted">No cash {share === null ? "in the wallet" : "given to this portfolio"}.</div>}
      <Hint style={{ marginTop: 10 }}>
        {share === null
          ? <>The whole cash wallet, unallocated cash included. </>
          : given && <>From the cash wallet this portfolio gets <b>{given}</b>. </>}
        <button type="button" className="cash-link" onClick={onOpenCash}>Edit balances and shares in Cash →</button>
      </Hint>
    </div>
  );
}

// ---------- Allocation: one card, four views on the sides of a turning cube ----------
const ALLOC_VIEWS = [
  { key: "cost", label: "Invested" },
  { key: "cur", label: "Current value" },
  { key: "type", label: "Asset type" },
  { key: "tag", label: "Tags" },
];
const mod4 = n => ((n % 4) + 4) % 4;

// A pack for each row of the asset type and tag views: the row's own color, white label
const plainPack = (label, color, type = "stock") => ({ type, label, colors: [color, "#FFFFFF", "#17171C"] });
const CASH_PACK = { type: "short", label: "CASH", colors: ["#FFD257", "#FFF6D6", "#5C4500"] };

function AllocationCube({ machine, poker, packs, holdings, tags, cashBase, active, money, targets = {}, onSaveTargets }) {
  // `turn` is unbounded so 4 → 1 keeps turning the same way; the face shown is turn mod 4
  const [turn, setTurn] = useState(() => {
    const i = ALLOC_VIEWS.findIndex(v => v.key === loadPref("allocView", "cost"));
    return i < 0 ? 0 : i;
  });
  const face = mod4(turn);
  // An extra has its own picture in place of the ring: a fridge of packs (Jihanki) or a tray of chips (Poker); the choice is remembered
  const [look, setLookState] = useState(() => (loadPref("allocLook", "fridge") === "chart" ? "chart" : "fridge"));
  const setLook = v => { setLookState(v); savePref("allocLook", v); };
  const fridge = machine && look === "fridge", tray = poker && look === "fridge";
  const goTurn = t => { setTurn(t); savePref("allocView", ALLOC_VIEWS[mod4(t)].key); };
  // Tabs take the shortest way round (3 → 0 is one step forward, not three back)
  const goFace = i => { const d = mod4(i - face); goTurn(turn + (d === 3 ? -1 : d)); };

  // Cube geometry follows the card: depth = half its width, height = the tallest face
  const stageRef = useRef(null);
  const faceRefs = useRef([]);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const measure = () => {
      const w = stageRef.current?.offsetWidth || 0;
      const h = Math.max(0, ...faceRefs.current.map(el => el?.scrollHeight || 0));
      setBox(b => (b.w === w && b.h === h ? b : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (stageRef.current) ro.observe(stageRef.current);
    faceRefs.current.forEach(el => el && ro.observe(el));
    return () => ro.disconnect();
  }, []);

  const swipe = useRef(null);
  const onKeyDown = e => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "ArrowRight") { e.preventDefault(); goTurn(turn + 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); goTurn(turn - 1); }
  };

  // Ticker views share one filter: hiding a ticker on Invested hides it on Current value too
  const [unchecked, toggle, showAll] = useUncheckedSet("pieUnchecked");
  const items = cashBase > 0.005
    ? [...holdings, { ticker: "CASH", cost: cashBase, curValue: cashBase, hasCur: true }]
    : holdings;
  const colorOf = t => t === "CASH" ? CASH_COLOR
    : COLORS[Math.max(0, items.findIndex(p => p.ticker === t)) % COLORS.length];
  const filter = { hidden: unchecked, onToggle: toggle, onShowAll: showAll };

  const autoColors = useMemo(() => packColors(holdings.map(p => p.ticker)), [holdings]);
  const tickerPack = fridge ? t => (t === "CASH" ? CASH_PACK
    : { type: holdings.find(p => p.ticker === t)?.assetType, label: t, colors: autoColors.get(t), look: packs[t.toUpperCase()] }) : undefined;

  const faces = [
    <Donut id="donutCost" tray={tray} active={active && face === 0} colorOf={colorOf} format={money} {...filter} packOf={tickerPack}
      items={items.map(p => ({ name: p.ticker, value: p.cost }))} />,
    <Donut id="donutCur" tray={tray} active={active && face === 1} colorOf={colorOf} format={money} {...filter} packOf={tickerPack}
      targets={targets.ticker} onSaveTargets={onSaveTargets && (t => onSaveTargets("ticker", t))}
      items={items.map(p => ({ name: p.ticker, value: holdingValue(p) }))} />,
    <TypePie tray={tray} fridge={fridge} holdings={holdings} cashBase={cashBase} active={active && face === 2} money={money}
      targets={targets.type} onSaveTargets={onSaveTargets && (t => onSaveTargets("type", t))} />,
    <TagPie tray={tray} fridge={fridge} holdings={holdings} tags={tags} cashBase={cashBase} active={active && face === 3} money={money}
      targets={targets.tag} onSaveTargets={onSaveTargets && (t => onSaveTargets("tag", t))} />,
  ];

  const half = box.w / 2;
  return (
    <>
      <SectionHead title="Allocation" infoTitle="Allocation views" info={<>
        <p><b>Invested</b> — cost basis per ticker. <b>Current value</b> — live value per ticker. Hiding a ticker hides it on both.</p>
        <p><b>Asset type</b> — stocks, ETFs, Thai funds, crypto and cash.</p>
        <p><b>Targets</b> — on Current value, Asset type and Tags, press <b>Set targets</b> to give each row a target %. The thin outer ring shows the target mix and each row its drift in percentage points (amber at 5pp or more). Targets are saved per portfolio.</p>
        <p><b>Reach the targets by</b> — choose <b>Buy only</b>, <b>Sell only</b> or <b>Buy and sell</b>, and each row shows how much that takes (before fees and tax). Rows with no target are left alone. The same choice is used in <b>Simulate → Rebalance</b>, where you can enter an amount of money and a fee.</p>
        <p><b>Tags</b> — only the tags you select are charted, normalized to 100% among themselves. A stock with several selected tags splits its value equally across them; stocks with no selected tag are excluded. Cash appears as its own slice.</p>
        {machine && <p><b>Fridge</b> — 100 packs, each 1% of the total, rounded to whole packs; the list has the exact shares, and the smallest may only be there. With targets the shelves have a place for every percent of them: dashed packs are still to buy, and what is above its target or has none is in the door.</p>}
        {poker && <p><b>Tray</b> — 100 chips, each 1% of the total, rounded to whole chips; the figures beside a rail are exact, and a share too small for a chip shows a sliver. With targets a line marks the target and dashed chips are still to buy.</p>}
        <p>Click a legend row to hide or show it; hover a row or slice to see its amount. Switch views with the tabs, the arrows, ← → keys, or a swipe.</p>
      </>}>
        <button type="button" className="png-btn" title="Download this view as PNG" aria-label="Download allocation as PNG"
          onClick={() => {
            const f = faceRefs.current[face];
            const svgEl = f?.querySelector(".donut-svg, .fridge-svg, .tray-svg");
            if (!svgEl) return;
            const legend = [...f.querySelectorAll(".dl-row:not(.off)")].map(r => ({
              color: r.querySelector(".swatch").style.background,
              label: r.querySelector(".dl-name").textContent,
              value: `${r.querySelector(".dl-val").textContent}  ${r.querySelector(".dl-pct").textContent}`,
            }));
            const label = ALLOC_VIEWS[face].label;
            exportSvgPng({ svg: svgEl, filename: `allocation-${slug(label)}-${today()}.png`, width: 760, chartWidth: fridge || tray ? 712 : 360,
              title: "Allocation · " + label, subtitle: `${today()} · ${legend.length} item${legend.length === 1 ? "" : "s"}`, legend: tray ? [] : legend });
          }}><Icon.download /> PNG</button>
        {(machine || poker) && (
          <div className="chart-range seg-sm" role="group" aria-label="Show allocation as">
            {[["fridge", poker ? "Tray" : "Fridge"], ["chart", "Chart"]].map(([k, l]) => (
              <button key={k} type="button" aria-pressed={look === k} className={"cr-btn" + (look === k ? " active" : "")} onClick={() => setLook(k)}>{l}</button>
            ))}
          </div>
        )}
        <div className="chart-range seg-sm" role="tablist" aria-label="Allocation view">
          {ALLOC_VIEWS.map((v, i) => (
            <button key={v.key} type="button" role="tab" aria-selected={face === i}
              className={"cr-btn" + (face === i ? " active" : "")} onClick={() => goFace(i)}>{v.label}</button>
          ))}
        </div>
      </SectionHead>
      <div className="cube-stage" ref={stageRef} tabIndex={0} onKeyDown={onKeyDown}
        aria-roledescription="carousel" aria-label={"Allocation by " + ALLOC_VIEWS[face].label.toLowerCase()}
        style={{ height: box.h ? box.h + 36 : undefined }}
        onPointerDown={e => { if (e.pointerType !== "mouse") swipe.current = e.clientX; }}
        onPointerUp={e => {
          if (swipe.current == null) return;
          const dx = e.clientX - swipe.current; swipe.current = null;
          if (Math.abs(dx) > 50) goTurn(turn + (dx < 0 ? 1 : -1));
        }}>
        <div className={"cube" + (REDUCED_MOTION ? " no-motion" : "")}
          style={{ transform: `translateZ(${-half}px)` }}>
          {faces.map((content, i) => (
            <div key={ALLOC_VIEWS[i].key} className={"cube-face panel" + (i === face ? " front" : "")}
              inert={i !== face}
              // each face turns by the same angle, which looks like the whole cube turning; the front face
              // ends at rotateY(0) (a turned cube left 90°/270° faces un-clickable in Chrome)
              style={{ transform: `rotateY(${(i - turn) * 90}deg) translateZ(${half}px)` }}>
              <div ref={el => (faceRefs.current[i] = el)} className="cube-face-inner">{content}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="cube-nav">
        <button type="button" className="cube-arrow" aria-label="Previous view" onClick={() => goTurn(turn - 1)}><Icon.chevLeft /></button>
        <div className="cube-dots">
          {ALLOC_VIEWS.map((v, i) => (
            <button key={v.key} type="button" className={i === face ? "on" : ""} aria-label={v.label} onClick={() => goFace(i)} />
          ))}
        </div>
        <button type="button" className="cube-arrow" aria-label="Next view" onClick={() => goTurn(turn + 1)}><Icon.chevRight /></button>
      </div>
    </>
  );
}

// ---------- Realized P/L: every sale at average cost ----------
function RealizedPanel({ realized, base, onOpenTicker }) {
  const money = v => fmtMoney(v, base);
  const [year, setYear] = useState("all");
  const years = realized.byYear;
  const yr = year === "all" ? null : years.find(y => String(y.year) === year);
  const rows = yr ? realized.sales.filter(s => s.date.getUTCFullYear() === yr.year) : realized.sales;
  const sum = yr || {
    proceeds: years.reduce((s, y) => s + y.proceeds, 0), basis: years.reduce((s, y) => s + y.basis, 0),
    pl: realized.total, count: realized.sales.length,
  };
  return (
    <>
      <SectionHead title="Realized P/L" sub={`${sum.count} sale${sum.count === 1 ? "" : "s"}`} infoTitle="Realized P/L" info={<>
        <p>Every sale with its <b>average-cost</b> basis: the cost removed is the average cost per unit at the time × units sold.
          Proceeds are the sale's Invested (total received − fee).</p>
        <p>P/L = proceeds − cost basis. Amounts are converted at each trade's own date rate.</p>
      </>}>
        {years.length > 0 && (
          <div className="chart-range seg-sm" role="tablist" aria-label="Year">
            {[["all", "All"], ...years.map(y => [String(y.year), String(y.year)])].map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={year === k}
                className={"cr-btn" + (year === k ? " active" : "")} onClick={() => setYear(k)}>{l}</button>
            ))}
          </div>
        )}
      </SectionHead>
      <div className="panel">
        {years.length > 0 && (
          <div className="rz-sum">
            <div><span>Proceeds</span><b>{money(sum.proceeds)}</b></div>
            <div><span>Cost basis</span><b>{money(sum.basis)}</b></div>
            <div><span>Realized P/L</span><b className={plClass(sum.pl)}>{fmtSigned(sum.pl, base)}</b></div>
            <div><span>Return on sold</span><b className={plClass(sum.pl)}>{fmtPct(sum.basis ? sum.pl / sum.basis * 100 : null)}</b></div>
          </div>
        )}
        <div className="table-wrap">
          <table className="rz-table">
            <thead><tr>
              <th className="left">Date</th><th className="left">Ticker</th><th>Units</th><th>Proceeds</th>
              <th>Cost basis</th><th>P/L</th><th>P/L %</th>
            </tr></thead>
            <tbody>
              {rows.length ? rows.map(s => (
                <tr key={s.id || s.symbol + s.date.toISOString()}>
                  <td className="left">{s.date.toISOString().slice(0, 10)}</td>
                  <td className="left"><button type="button" className="ticker-link" onClick={() => onOpenTicker?.(s.ticker, s.assetType)}>{s.ticker}</button>
                    {s.oversold && <span className="ir-warn" title="Sold more units than were held at the time — only the held units carry a cost basis"> ⚠</span>}</td>
                  <td>{fmtSh(s.shares)}</td>
                  <td>{money(s.proceeds)}</td>
                  <td>{money(s.basis)}</td>
                  <td className={plClass(s.pl)}>{fmtSigned(s.pl, base)}</td>
                  <td className={plClass(s.plPct)}>{fmtPct(s.plPct)}</td>
                </tr>
              )) : <tr><td colSpan={7} className="empty">No sales yet</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

// ---------- Allocation by tag ----------
function TagPie({ tray, fridge, holdings, tags, cashBase, active, money, targets, onSaveTargets }) {
  const [unchecked, toggle, showAll] = useUncheckedSet("tagUnchecked");
  const known = allTags(tags);
  const list = cashBase > 0.005 ? [...known, "Cash"] : known; // cash joins as its own tag/slice
  const colorOf = tag => tag === "Untagged" ? UNTAGGED_COLOR
    : tag === "Cash" ? CASH_COLOR
    : COLORS[Math.max(0, known.indexOf(tag)) % COLORS.length];

  if (!list.length)
    return <Donut id="donutTag" items={[]} colorOf={colorOf} active={active}
      emptyText="Add tags in the Holdings table's Tags column, then they appear here" />;

  // Selected tags only, normalized among themselves. A stock splits its value equally across
  // the selected tags it carries; stocks with no selected tag are excluded.
  const selected = new Set(list.filter(t => !unchecked.has(t)));
  const tagVal = {};
  for (const p of holdings) {
    const v = holdingValue(p);
    const mine = parseTags(tags[p.ticker]).filter(t => selected.has(t));
    if (mine.length) { const share = v / mine.length; mine.forEach(t => (tagVal[t] = (tagVal[t] || 0) + share)); }
  }
  if (cashBase > 0.005 && selected.has("Cash")) tagVal.Cash = (tagVal.Cash || 0) + cashBase;
  // Every tag gets a legend row; a hidden tag has no value (values depend on which tags are selected)
  const packOf = name => (name === "Cash" ? CASH_PACK : plainPack(name, colorOf(name)));
  return <Donut id="donutTag" tray={tray} packOf={fridge ? packOf : undefined} active={active} colorOf={colorOf} format={money}
    hidden={unchecked} onToggle={toggle} onShowAll={showAll} targets={targets} onSaveTargets={onSaveTargets} cashName="Cash"
    items={list.map(name => ({ name, value: selected.has(name) ? tagVal[name] || 0 : null }))} />;
}

// ---------- Allocation by asset type (stock / ETF / Thai fund / crypto + cash) ----------
function TypePie({ tray, fridge, holdings, cashBase, active, money, targets, onSaveTargets }) {
  const [unchecked, toggle, showAll] = useUncheckedSet("typeUnchecked");
  const val = {};
  for (const p of holdings) {
    const name = assetLabel(p.assetType);
    val[name] = (val[name] || 0) + holdingValue(p);
  }
  if (cashBase > 0.005) val.Cash = cashBase;
  const colorOf = name => name === "Cash" ? CASH_COLOR
    : assetColor(ASSET_TYPES.find(a => a.label === name)?.id);
  const packOf = name => (name === "Cash" ? CASH_PACK : plainPack(name, colorOf(name), ASSET_TYPES.find(a => a.label === name)?.id));
  return <Donut id="donutType" tray={tray} packOf={fridge ? packOf : undefined} active={active} colorOf={colorOf} format={money}
    hidden={unchecked} onToggle={toggle} onShowAll={showAll} targets={targets} onSaveTargets={onSaveTargets} cashName="Cash"
    items={Object.entries(val).map(([name, value]) => ({ name, value }))} />;
}

