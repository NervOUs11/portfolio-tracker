import { memo, useEffect, useMemo, useState } from "react";
import { fmtMoney, fmtPct, fmtSigned, holdingValue, loadPref, plClass, savePref } from "../lib/portfolio.js";
import { ASSET_TYPES, assetLabel, CURRENCIES, ccySym } from "../lib/assets.js";
import { cashRows, cashSym } from "../lib/wallet.js";
import { machinePage, returnPct, SORTS, stock } from "../lib/vending.js";
import { BOARD, cardName, dealCards, JOKER } from "../lib/poker.js";
import { cardArt, CARD_FONTS, CARD_STYLES, cardStyle } from "../lib/cardArt.js";
import { PickedCash } from "./VendingMachine.jsx";

const MAX_CHIPS = 4;
const SUIT_SIGNS = { stock: "♠", etf: "♥", crypto: "♦", fund: "♣" };
const rankName = r => ({ A: "Ace", K: "King", Q: "Queen", J: "Jack", [JOKER]: "Joker" }[r] || r);
const short = pct => (pct == null ? "No price" : (pct >= 0 ? "▲" : "▼") + Math.abs(pct).toFixed(1) + "%");

/** Loads the card fonts once; the link stays for the next visit. */
export function useCardFonts() {
  useEffect(() => {
    if (document.querySelector(`link[href="${CARD_FONTS}"]`)) return;
    document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: CARD_FONTS }));
  }, []);
}

/** One card, 100 × 140. `name` and `pct` go on the band in the middle; without `pct` (undefined) only the name. */
const Card = memo(function Card({ style: P, suit, rank, name, pct }) {
  const lines = cardName(name), two = lines.length > 1, scale = P.scale || 1;
  const size = Math.min((two ? 10.5 : 14) * scale, 80 / (Math.max(...lines.map(l => l.length)) * P.wide));
  const only = pct === undefined, h = two ? 38 : 31, y = 70 - h / 2, r = P.round ?? 7;
  const corner = <text x="13" y="22" textAnchor="middle" fontSize={(rank === "10" ? 13 : 19) * (P.scale ? 1.2 : 1)} fontWeight="700" fill={P.ink[suit]} style={{ fontFamily: P.rankFont, fontVariantNumeric: "lining-nums" }}>{rank === JOKER ? "★" : rank}</text>;
  return (
    <svg className="pk-card" viewBox="0 0 100 140" aria-hidden="true">
      <rect x="1" y="3" width="98" height="138" rx={r} fill="#000" opacity=".35" />
      <rect className="pk-paper" x=".5" y=".5" width="99" height="139" rx={r} fill={P.paper} stroke={P.edge} />
      {P.frame && <rect x="3.6" y="3.6" width="92.8" height="132.8" rx={Math.max(1, r - 3)} fill="none" stroke={P.frame} strokeWidth=".7" />}
      <g dangerouslySetInnerHTML={{ __html: cardArt(P, suit, rank) }} />{/* made from constants only (lib/cardArt.js) */}
      {corner}<g transform="rotate(180 50 70)">{corner}</g>
      <rect x="7" y={y} width="86" height={h} rx={Math.min(3, r)} fill={P.band} stroke={P.bandEdge || P.edge} strokeWidth=".9" />
      {lines.map((l, i) => <text key={i} x="50" y={only ? 70 + size * 0.36 : y + 1.6 + size * (0.82 + i * 1.02)} textAnchor="middle" fontSize={size} fontWeight="700" fill={P.nameInk} style={{ fontFamily: P.font }}>{l}</text>)}
      {!only && <text x="50" y={y + h - 3.6} textAnchor="middle" fontSize="11.5" fontWeight="700" fill={pct == null ? P.nameInk : pct >= 0 ? P.gain : P.loss}>{short(pct)}</text>}
    </svg>
  );
});

/** Three kings in different styles, for the switch in Settings. */
export function SampleCards() {
  useCardFonts();
  return <span className="pk-sample">{["deco", "khon", "animals"].map((id, i) => <Card key={id} style={cardStyle(id)} suit={"shd"[i]} rank="K" name="KING" />)}</span>;
}

const Chip = ({ c, children }) => <span className={"pk-chip " + c}>{children}</span>;

/** The holding that was picked: its card, large, and its figures. */
function Picked({ p, card, art, total, base, onOpen }) {
  const pct = returnPct(p), pl = p.hasCur ? p.curValue - p.cost : null;
  const rows = [
    ["Current value", p.hasCur ? fmtMoney(p.curValue, base) : "–"], ["Unrealized P/L", pl == null ? "–" : fmtSigned(pl, base), plClass(pl)],
    ["Return", fmtPct(pct), plClass(pct)], ["Invested", fmtMoney(p.cost, base)],
    ["Share of holdings", total > 0 ? (holdingValue(p) / total * 100).toFixed(1) + "%" : "–"],
  ];
  return (
    <div className="vm-picked pk-picked">
      <Card style={art} {...card} name={p.ticker} pct={pct} />
      <div>
        <h3 title={p.ticker}>{p.ticker}</h3>
        <p className="muted">{rankName(card.rank)} of {SUIT_SIGNS[p.assetType] || "♠"} {assetLabel(p.assetType)}</p>
        <dl>{rows.map(([k, v, cls]) => <div key={k}><dt>{k}</dt><dd className={cls}>{v}</dd></div>)}</dl>
        <button type="button" className="btn-primary" onClick={() => onOpen(p.ticker, p.assetType)}>Open details</button>
      </div>
    </div>
  );
}

/**
 * The holdings as cards on a poker table (Poker, an extra on top of any theme). The suit is the asset type and the rank the size
 * within it (lib/poker.js); filtering and sorting move the cards but never change them. The first five of a page are on the board,
 * the rest is the hand. The chips switch the currency and hold the cash: { balances, share, total, rates, onOpen }.
 */
export default function PokerTable({ holdings, cv, onBase, onOpenTicker, cash }) {
  useCardFonts();
  const [artId, setArtId] = useState(() => cardStyle(loadPref("cardArt", "deco")).id);
  const [sort, setSortState] = useState(() => { const s = loadPref("vendingSort", "value"); return SORTS.some(([k]) => k === s) ? s : "value"; });
  const [type, setTypeState] = useState("all");
  const [wanted, setPage] = useState(0);
  const [symbol, setSymbol] = useState(null);
  const [cashOn, setCashOn] = useState(false);
  const setSort = s => { setSortState(s); savePref("vendingSort", s); setPage(0); };
  const setType = t => { setTypeState(t); setPage(0); };
  const pickArt = id => { setArtId(id); savePref("cardArt", id); };

  const art = cardStyle(artId), base = cv.base;
  const cards = useMemo(() => dealCards(holdings), [holdings]);
  const types = ASSET_TYPES.filter(t => holdings.some(p => (p.assetType || "stock") === t.id));
  const shown = type !== "all" && !types.some(t => t.id === type) ? "all" : type; // the last one of a type was sold
  const list = useMemo(() => stock(holdings, shown, sort), [holdings, shown, sort]);
  const { slots, page, pages } = machinePage(list, wanted);
  const board = slots.slice(0, BOARD), hand = slots.slice(BOARD).filter(Boolean);
  const total = holdings.reduce((s, p) => s + holdingValue(p), 0), cost = holdings.reduce((s, p) => s + p.cost, 0);
  const pct = cost ? (total - cost) / cost * 100 : null;
  const p = holdings.find(x => x.symbol === symbol) || list[0], showCash = cashOn || !p, coins = cashRows(cash.balances);

  const seg = (value, on, set, off) => ({ type: "button", className: "cr-btn" + (on === value ? " active" : ""), "aria-pressed": on === value, disabled: off, onClick: () => set(value) });
  const button = (x, style) => {
    const card = cards.get(x.symbol), ret = returnPct(x);
    return (
      <button key={x.symbol} type="button" className="pk-pick" style={style} aria-pressed={!showCash && x === p} title={x.ticker}
        aria-label={`${x.ticker}, ${rankName(card.rank)}, ${assetLabel(x.assetType)}, ${ret == null ? "no price" : fmtPct(ret)}`} onClick={() => { setSymbol(x.symbol); setCashOn(false); }}>
        <Card style={art} suit={card.suit} rank={card.rank} name={x.ticker} pct={ret} />
      </button>
    );
  };

  return (
    <div className="vm pk">
      <div className="vm-tools">
        <div className="chart-range seg-sm" role="group" aria-label="Show">
          <button {...seg("all", shown, setType)}>All</button>
          {ASSET_TYPES.map(t => <button key={t.id} {...seg(t.id, shown, setType, !types.includes(t))}>{SUIT_SIGNS[t.id]}{"\uFE0E"} {t.label}</button>)}
        </div>
        <div className="chart-range seg-sm" role="group" aria-label="Sort by">{SORTS.map(([k, l]) => <button key={k} {...seg(k, sort, setSort)}>{l}</button>)}</div>
        {pages > 1 && (
          <div className="chart-range seg-sm vm-pager" role="group" aria-label="Page">
            <button type="button" className="cr-btn" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</button>
            <span aria-live="polite">{page + 1} / {pages}</span>
            <button type="button" className="cr-btn" aria-label="Next page" disabled={page === pages - 1} onClick={() => setPage(page + 1)}>›</button>
          </div>
        )}
      </div>
      <div className="pk-grid">
        <div className="pk-side">
          {showCash ? <PickedCash cash={cash} cv={cv} total={total} /> : <Picked p={p} card={cards.get(p.symbol)} art={art} total={total} base={base} onOpen={onOpenTicker} />}
        </div>
        <div className="pk-wrap">
          <div className="pk-table">
            <div className="pk-pot"><span>Pot</span><b>{ccySym(base)}{Math.round(total).toLocaleString("en-US")}</b>{pct != null && <i className={pct < 0 ? "down" : undefined}>{short(pct)} on cost</i>}</div>
            <div className="pk-board">{board.map((x, i) => (x ? button(x) : <span key={i} className="pk-place" />))}</div>
            <div className="pk-chips" role="group" aria-label="Currency">
              <div>{CURRENCIES.map(c => <button key={c} type="button" aria-pressed={base === c} aria-label={"Show in " + c} title={"Show in " + c} onClick={() => onBase(c)}><Chip c={c}>{ccySym(c)}</Chip></button>)}</div>
              <span>Currency</span>
            </div>
            <button type="button" className="pk-cash" aria-pressed={showCash} aria-label={`Cash, ${fmtMoney(cash.total, base)}`} onClick={() => setCashOn(true)}>
              <span className="pk-stack">{(coins.length ? coins.slice(0, MAX_CHIPS) : [[base]]).map(([c]) => <Chip key={c} c={"cash " + c}>{cashSym(c).trim()}</Chip>)}{coins.length > MAX_CHIPS && <b>+{coins.length - MAX_CHIPS}</b>}</span>
              <span>{coins.length ? "Cash " + ccySym(base) + Math.round(cash.total).toLocaleString("en-US") : "No cash"}</span>
            </button>
            <div className="pk-hand">{hand.map((x, i) => button(x, { "--a": `${((i - (hand.length - 1) / 2) * 6).toFixed(1)}deg` }))}</div>
          </div>
        </div>
      </div>
      <fieldset className="pk-arts">
        <legend>Card art</legend>
        {CARD_STYLES.map(s => (
          <label key={s.id}>
            <input type="radio" name="cardArt" checked={s.id === art.id} onChange={() => pickArt(s.id)} />
            <Card style={s} suit="s" rank="K" name="KING" /><span>{s.name}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
