import { CASH_CHIP } from "../lib/chipTray.js";
import { useCardFonts } from "./PokerTable.jsx";

const H = 40, STRIPES = [[5, 4], [16, 8], [31, 4]]; // height of a chip and the marks on its edge
const range = n => Array.from({ length: n }, (_, i) => i);

/** The chips of one rail, `u` wide each: those held, dashed places still to buy, and a line at the target. */
function Chips({ rail, color, held, u }) {
  const { chips = 0, buy = 0, target = null } = rail || {};
  const w = (chips || (held ? 0.3 : 0)) * u, mark = color === CASH_CHIP ? "#E6C577" : "#FFFFFF";
  return (
    <>
      {w > 0 && <rect width={w} height={H} fill={color} />}
      {w > 0 && STRIPES.map(([y, h]) => <rect key={y} y={y} width={w} height={h} fill={mark} fillOpacity=".9" />)}
      {chips > 0 && <path d={range(chips).map(i => `M${(i + 1) * u} 0V${H}`).join("")} fill="none" stroke="#120B07" strokeWidth={u * 0.12} />}
      {buy > 0 && <path d={range(buy).map(i => `M${(chips + i + 0.14) * u} 2H${(chips + i + 0.86) * u}V${H - 2}H${(chips + i + 0.14) * u}Z`).join("")}
        fill="none" stroke="#B59A62" strokeWidth="1" strokeDasharray="3 2.5" vectorEffect="non-scaling-stroke" />}
      {target > 0 && <path d={`M${target * u} -4V${H + 4}`} fill="none" stroke="#FFF3CF" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />}
    </>
  );
}

/** A rail of the tray, as wide as its place in the row. room: how many chips it holds. */
export function ChipRail({ rail, room, color, held }) {
  return (
    <span className="tray-rail" aria-hidden="true">
      <svg viewBox={`0 0 ${room * 10} ${H}`} preserveAspectRatio="none"><Chips rail={rail} color={color} held={held} u={10} /></svg>
    </span>
  );
}

/** The line over the rails: what a chip is, and the total. */
export function TrayHead({ children }) {
  useCardFonts();
  return <div className="tray-head"><span>1 chip = 1%</span><b>{children}</b></div>;
}

/** The whole tray as one drawing. Never on screen: it is what the PNG button saves. rows: [{ name, color, amount, share, rail }] */
export function TrayPicture({ rows, room }) {
  const per = Math.ceil(rows.length / 2), W = 1060, ROW = 58, cut = s => (s.length > 14 ? s.slice(0, 13) + "…" : s);
  return (
    <svg className="tray-svg" viewBox={`0 0 ${W} ${per * ROW + 20}`} aria-hidden="true">
      <rect x="1" y="1" width={W - 2} height={per * ROW + 18} rx="14" fill="#2A1A10" stroke="#E6C577" strokeWidth="2" />
      {rows.map((r, i) => (
        <g key={r.name} transform={`translate(${20 + Math.floor(i / per) * 520} ${14 + (i % per) * ROW})`}>
          <text x="0" y="22" fontSize="15" fontWeight="700" fill="#E6C577">{cut(r.name)}</text>
          <text x="0" y="40" fontSize="12" fill="#D9C7A0">{r.amount}</text>
          <rect x="126" y="2" width="300" height="48" rx="9" fill="#120B07" stroke="#6B4F2A" />
          <g transform="translate(131 6)"><Chips rail={r.rail} color={r.color} held u={290 / room} /></g>
          <text x="496" y="31" textAnchor="end" fontSize="15" fontWeight="700" fill="#FFFFFF">{r.share}</text>
        </g>
      ))}
    </svg>
  );
}
