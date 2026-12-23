import { useEffect, useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { fmtMoney, totalPaid, netProceeds, CHART_COLORS as C, loadPref, savePref } from "../lib/portfolio.js";
import { convert, ccySym, CURRENCIES } from "../lib/assets.js";
import {
  newGoal, monthsUntil, monthLabel, futureValue, projectPath, requiredMonthly, monthsToReach,
  requiredReturn, fmtMonths, MAX_MONTHS,
} from "../lib/goals.js";
import { useChartStyle } from "../lib/chartStyle.js";
import SeriesShape, { SideLine, BandShape } from "../components/SeriesShape.jsx";
import { useAnime } from "../hooks/anime.js";
import { Card, Hint, SectionHead, ConfirmDialog, showTip, hideTip } from "../components/common.jsx";

const SPREAD = 3; // ± % / yr for the good / bad case band
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtYm = ym => { const [y, m] = ym.split("-"); return `${MONTHS[+m - 1]} ${y}`; };
const pctStr = v => (v == null || !isFinite(v) ? "–" : v.toFixed(v >= 10 || v <= -10 ? 1 : 2) + "%");
const compact = (v, ccy) => {
  const a = Math.abs(v), s = (v < 0 ? "-" : "") + ccySym(ccy);
  if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, "") + "M";
  if (a >= 1e3) return s + (a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "k";
  return s + Math.round(a);
};

const TXT = {
  progress: <p>มูลค่าพอร์ตตอนนี้ (ราคา live{" "}และรวมเงินสดถ้าเลือกไว้) เทียบกับเป้าหมาย</p>,
  projected: <>
    <p>มูลค่าที่คาดว่าจะมี ณ วันครบกำหนด ถ้า<b>เติมเงินทุกเดือน</b>ตามที่ตั้งไว้ และพอร์ตโต<b>ตามผลตอบแทนที่คาด</b>ทบต้นรายเดือน</p>
    <p>เป็นการประมาณแบบเส้นตรง ตลาดจริงขึ้นลงไม่สม่ำเสมอ — ดูช่วงดี/แย่ (±{SPREAD}% ต่อปี) ในกราฟประกอบ</p>
  </>,
  required: <p>ต้องเติมเงินเดือนละเท่าไรถึงจะถึงเป้าตรงวันที่ตั้งไว้ ที่ผลตอบแทนที่คาด (0 = แค่ปล่อยให้โตเองก็ถึง)</p>,
  reach: <p>ถ้าเติมเงินเท่าเดิมทุกเดือน จะถึงเป้าเมื่อไร</p>,
  reqRet: <p>ถ้าเติมเงินเท่าเดิม ต้องได้ผลตอบแทนเฉลี่ยปีละกี่ % ถึงจะถึงเป้าตรงเวลา</p>,
};

export default function GoalsPage({ active, pid, goals, onSave, curValue, cashBase, base, cv, txs, perf }) {
  const [list, setList] = useState(goals);
  const [selId, setSelId] = useState(() => loadPref("goalSel:" + pid, null));
  const [confirmDel, setConfirmDel] = useState(false);
  useEffect(() => { setList(goals); }, [goals, pid]);
  useEffect(() => { setSelId(loadPref("goalSel:" + pid, null)); }, [pid]);
  const select = id => { setSelId(id); savePref("goalSel:" + pid, id); };

  // Debounced save of the whole list
  const timer = useRef(null);
  const persist = next => {
    setList(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onSave(next), 500);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const goal = list.find(g => g.id === selId) || list[0] || null;
  const update = patch => persist(list.map(g => (g.id === goal.id ? { ...g, ...patch } : g)));
  const add = () => { const g = newGoal(base); persist([...list, g]); select(g.id); };
  const remove = () => {
    setConfirmDel(false);
    const next = list.filter(g => g.id !== goal.id);
    clearTimeout(timer.current); setList(next); onSave(next);
    select(next[0]?.id ?? null);
  };

  // Average net money added per month over the last 12 months (base currency)
  const avgAdded = useMemo(() => {
    const since = new Date(); since.setFullYear(since.getFullYear() - 1);
    const net = txs.reduce((s, t) => {
      if (t.date < since || t.action === "Split") return s;
      if (t.action === "Sell") return s - cv.tx(t, netProceeds(t));
      return s + cv.tx(t, totalPaid(t));
    }, 0);
    return net / 12;
  }, [txs, cv]);
  const cagr = perf?.status === "ok" ? perf.data.twrAnnual : null;

  const ref = useRef(null);
  useAnime(ref, () => {
    animate("section", { opacity: { from: 0, to: 1 }, y: { from: 16, to: 0 }, duration: 520, ease: "outQuart", delay: stagger(80) });
  }, [goal?.id], active);

  if (!goal) {
    return (
      <section>
        <div className="panel goal-empty">
          <div className="goal-empty-title">Set a goal for this portfolio</div>
          <p>Pick a target amount and a date — see if you're on track, how much to add each month,
            and when you'd get there at your current pace.</p>
          <button type="button" className="btn-primary" onClick={add}>+ New goal</button>
        </div>
      </section>
    );
  }

  const g = goal;
  const toG = v => convert(v, base, g.currency, cv.live);
  const money = v => fmtMoney(v, g.currency);
  const pv = Math.max(0, toG(curValue + (g.includeCash ? cashBase : 0)));
  const target = +g.target || 0;
  const monthly = +g.monthly || 0;
  const ret = +g.ret || 0;
  const n = monthsUntil(g.date);
  const hasDate = n != null && n > 0;
  const progress = target > 0 ? pv / target : 0;
  const projected = hasDate ? futureValue(pv, monthly, ret, n) : null;
  const need = hasDate ? requiredMonthly(pv, target, ret, n) : null;
  const reachIn = monthsToReach(pv, monthly, ret, target);
  const needRet = hasDate ? requiredReturn(pv, monthly, target, n) : null;
  const onTrack = projected != null && projected >= target;
  const reached = pv >= target && target > 0;

  return (
    <div ref={ref}>
      <div className="goal-tabs">
        {list.map(x => (
          <button key={x.id} className={"goal-chip" + (x.id === g.id ? " active" : "")} onClick={() => select(x.id)}>
            {x.name || "Goal"}
          </button>
        ))}
        <button type="button" className="sim-add-row goal-add" onClick={add}>+ New goal</button>
      </div>

      <section>
        <SectionHead title="Goal" sub={`amounts in ${g.currency}`} />
        <div className="panel">
          <div className="goal-form">
            <label className="goal-name">Name<input value={g.name} maxLength={80} onChange={e => update({ name: e.target.value })} /></label>
            <label>Target amount
              <span className="goal-ccy-field">
                <NumInput value={g.target} onChange={v => update({ target: v })} step="1000" />
                <span className="sim-modes seg-sm">
                  {CURRENCIES.map(c => (
                    <button key={c} type="button" className={"sim-mode-btn" + (g.currency === c ? " active" : "")}
                      title={`Goal in ${c}`}
                      onClick={() => c !== g.currency && update({
                        currency: c,
                        target: Math.round(convert(target, g.currency, c, cv.live)),
                        monthly: Math.round(convert(monthly, g.currency, c, cv.live)),
                      })}>{ccySym(c)} {c}</button>
                  ))}
                </span>
              </span>
            </label>
            <label>Target date<input type="month" value={g.date} min={monthLabel(1)} onChange={e => update({ date: e.target.value })} /></label>
            <label>Add each month<NumInput value={g.monthly} onChange={v => update({ monthly: v })} step="100" /></label>
            <label>Expected return<span className="goal-unit"><NumInput value={g.ret} onChange={v => update({ ret: v })} step="0.5" /><span>% / yr</span></span></label>
            <label className="goal-check"><input type="checkbox" checked={g.includeCash !== false}
              onChange={e => update({ includeCash: e.target.checked })} /> Count cash</label>
            <button type="button" className="sim-row-del goal-del" title="Delete goal" onClick={() => setConfirmDel(true)}>✕</button>
          </div>
          <Hint>
            {avgAdded > 0 && <>Over the last 12 months you added about <b>{money(toG(avgAdded))}</b> / month{" "}
              <button type="button" className="link-btn" onClick={() => update({ monthly: Math.round(toG(avgAdded)) })}>use</button>. </>}
            {cagr != null && isFinite(cagr) && <>This portfolio's CAGR (TWR) so far is <b>{(cagr * 100).toFixed(2)}%</b>{" "}
              <button type="button" className="link-btn" onClick={() => update({ ret: Math.round(cagr * 1000) / 10 })}>use</button>
              {" "}— past returns don't promise future ones.</>}
            {avgAdded <= 0 && cagr == null && <>Values are today's {g.includeCash !== false ? "holdings + cash" : "holdings"}, converted to {g.currency} at the live rate.</>}
          </Hint>
        </div>
      </section>

      <section>
        <SectionHead title="Where you stand" sub={hasDate ? `${fmtMonths(n)} to ${fmtYm(g.date)}` : "set a future date"} />
        <div className="panel goal-progress">
          <div className="goal-prog-top">
            <span><b>{money(pv)}</b> of {money(target)}</span>
            <span className={reached ? "pos" : ""}>{(progress * 100).toFixed(1)}%</span>
          </div>
          <div className="goal-bar">
            <div className="goal-bar-fill" style={{ width: Math.min(100, progress * 100) + "%" }} />
            {projected != null && !reached && target > 0 && (
              <div className={"goal-bar-proj" + (onTrack ? " ok" : "")}
                style={{ left: Math.min(100, progress * 100) + "%", width: Math.max(0, Math.min(100, projected / target * 100) - progress * 100) + "%" }} />
            )}
          </div>
          <div className="goal-prog-note">
            {reached ? "Goal reached 🎉"
              : !hasDate ? "Pick a target date in the future to see a projection."
              : onTrack ? `On track — projected ${money(projected)} by ${fmtYm(g.date)}`
              : `Short by ${money(target - projected)} at this pace`}
          </div>
        </div>
        <div className="cards cards-4 goal-cards">
          <Card label="Progress" info={TXT.progress} value={progress * 100} format={v => v.toFixed(1) + "%"}
            cls={reached ? "pos" : ""} delta={`${money(Math.max(0, target - pv))} to go`} />
          <Card label={hasDate ? `Projected · ${fmtYm(g.date)}` : "Projected"} info={TXT.projected} value={projected} format={money}
            cls={projected == null ? "" : onTrack ? "pos" : "neg"}
            delta={projected == null ? "" : onTrack ? `+${money(projected - target)} above target` : `${money(target - projected)} short`}
            deltaCls={projected == null ? "" : onTrack ? "pos" : "neg"} />
          <Card label="Needed each month" info={TXT.required} value={need} format={money}
            delta={need == null ? "" : need <= monthly + 0.005 ? `you add ${money(monthly)} ✓` : `${money(need - monthly)} more than now`}
            deltaCls={need == null ? "" : need <= monthly + 0.005 ? "pos" : "neg"} />
          <Card label="At this pace you get there" info={TXT.reach}
            text={reachIn === 0 ? "now" : reachIn == null ? "not within 100 yrs" : fmtYm(monthLabel(reachIn))}
            delta={reachIn == null || reachIn === 0 ? "" : `in ${fmtMonths(reachIn)}${hasDate ? (reachIn <= n ? " · before the date" : ` · ${fmtMonths(reachIn - n)} late`) : ""}`}
            deltaCls={hasDate && reachIn != null ? (reachIn <= n ? "pos" : "neg") : ""} />
        </div>
      </section>

      <section>
        <SectionHead title="Projection" sub={`${pctStr(ret)} / yr, band ${pctStr(ret - SPREAD)} – ${pctStr(ret + SPREAD)}`} />
        <div className="panel">
          <ProjectionChart pv={pv} monthly={monthly} ret={ret} target={target} n={n} reachIn={reachIn} ccy={g.currency} active={active} />
          <div className="chart-legend">
            <span className="lg-chip lg-main"><i style={{ background: C.v }} />Expected</span>
            <span className="lg-chip"><i style={{ background: "color-mix(in srgb, var(--chart-main) 35%, transparent)" }} />±{SPREAD}% / yr</span>
            <span className="lg-chip"><i style={{ background: C.inv }} />Money added only</span>
            <span className="lg-chip"><i style={{ background: C.voo }} />Target</span>
          </div>
        </div>
      </section>

      {hasDate && (
        <section>
          <SectionHead title="What it takes" sub={`to reach ${money(target)} by ${fmtYm(g.date)}`}
            info={TXT.reqRet} infoTitle="Required return" />
          <ScenarioTable pv={pv} monthly={monthly} ret={ret} target={target} n={n} money={money} needRet={needRet} />
        </section>
      )}

      {confirmDel && (
        <ConfirmDialog title={`Delete "${g.name}"?`} confirmLabel="Delete goal" danger onConfirm={remove} onCancel={() => setConfirmDel(false)}>
          <p>This removes the goal from this portfolio.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

/** Number input that keeps what is typed ("1.", "") while sending the parsed number up. */
function NumInput({ value, onChange, step }) {
  const [text, setText] = useState(value == null ? "" : String(value));
  useEffect(() => { if (parseFloat(text) !== +value) setText(value == null ? "" : String(value)); }, [value]); // eslint-disable-line
  return <input type="number" min="0" step={step} value={text}
    onChange={e => { setText(e.target.value); const v = parseFloat(e.target.value); onChange(isFinite(v) ? v : 0); }} />;
}

function ScenarioTable({ pv, monthly, ret, target, n, money, needRet }) {
  const rates = [...new Set([ret - SPREAD, ret, ret + SPREAD, 4, 8].map(r => Math.round(r * 10) / 10))].sort((a, b) => a - b);
  return (
    <div className="panel table-wrap">
      <table className="year-table">
        <thead><tr>
          <th className="left">Return / yr</th><th>Needed each month</th><th>Projected with {money(monthly)} / mo</th><th>Reach target</th>
        </tr></thead>
        <tbody>
          {rates.map(r => {
            const need = requiredMonthly(pv, target, r, n);
            const fv = futureValue(pv, monthly, r, n);
            const reach = monthsToReach(pv, monthly, r, target);
            return (
              <tr key={r} className={r === Math.round(ret * 10) / 10 ? "risk-mine" : ""}>
                <td className="left">{pctStr(r)}{r === Math.round(ret * 10) / 10 ? " · expected" : ""}</td>
                <td className={need <= monthly + 0.005 ? "pos" : ""}>{money(need)}</td>
                <td className={fv >= target ? "pos" : "neg"}>{money(fv)}</td>
                <td>{reach === 0 ? "now" : reach == null ? "100+ yrs" : `${fmtYm(monthLabel(reach))} · ${fmtMonths(reach)}`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Hint>Adding {money(monthly)} a month, you need about{" "}
        <b>{needRet == null ? "more than 100%" : needRet <= -99 ? "no growth at all" : pctStr(needRet)}</b>
        {needRet != null && needRet > -99 ? " a year" : ""} to hit the target on time.</Hint>
    </div>
  );
}

// ---------- Projection chart: expected path, good/bad band, money added, target line ----------
function ProjectionChart({ pv, monthly, ret, target, n, reachIn, ccy, active }) {
  const W = 860, H = 280, l = 62, r = 14, t = 14, b = 26;
  const geo = useMemo(() => {
    // Horizon: the goal date, or when it's reached, plus some room — at least 2 years, at most 50
    const base = Math.max(n > 0 ? n : 0, reachIn ?? 0, 24);
    const N = Math.min(600, MAX_MONTHS, Math.ceil(base * 1.15));
    const mid = projectPath(pv, monthly, ret, N);
    const lo = projectPath(pv, monthly, ret - SPREAD, N);
    const hi = projectPath(pv, monthly, ret + SPREAD, N);
    const added = mid.map(p => ({ m: p.m, v: pv + monthly * p.m }));
    const maxV = Math.max(target * 1.1, ...hi.map(p => p.v), 1);
    const step = niceStep(maxV / 4);
    const top = Math.ceil(maxV / step) * step;
    const X = m => l + (W - l - r) * m / N;
    const Y = v => t + (H - t - b) * (1 - v / top);
    const line = s => s.map(p => [X(p.m), Y(p.v)]);
    const grid = [];
    for (let v = 0; v <= top + 1e-9; v += step) grid.push({ v, y: Y(v) });
    const years = N / 12, every = years > 30 ? 10 : years > 12 ? 5 : years > 5 ? 2 : 1;
    const ticks = [];
    for (let m = 0; m <= N; m += every * 12) ticks.push({ x: X(m), label: monthLabel(m).slice(0, 4) });
    return { N, mid, lo, hi, X, Y, grid, ticks, addedPts: line(added), midPts: line(mid), loPts: line(lo), hiPts: line(hi) };
  }, [pv, monthly, ret, target, n, reachIn]);

  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  const chartStyle = useChartStyle();
  useAnime(ref, () => {
    animate(".proj-band", { opacity: { from: 0, to: 1 }, duration: 800, ease: "outQuad" });
  }, [geo.N, chartStyle], active);

  const onMove = e => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * W;
    const m = Math.max(0, Math.min(geo.N, Math.round((x - l) / (W - l - r) * geo.N)));
    setHover(m);
    const f = v => fmtMoney(v, ccy);
    showTip(e, `<b>${fmtYm(monthLabel(m))}</b><br>Expected: <b>${f(geo.mid[m].v)}</b><br>` +
      `Range: ${f(geo.lo[m].v)} – ${f(geo.hi[m].v)}<br>Money added: ${f(pv + monthly * m)}`);
  };

  const ty = geo.Y(target);
  return (
    <div ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" onMouseMove={onMove} onMouseLeave={() => { setHover(null); hideTip(); }}>
        {geo.grid.map((gr, i) => (
          <g key={i}>
            <line x1={l} x2={W - r} y1={gr.y} y2={gr.y} stroke={C.grid} strokeDasharray={i ? "2 4" : undefined} />
            <text x={l - 8} y={gr.y + 4} textAnchor="end" className="axis-text">{compact(gr.v, ccy)}</text>
          </g>
        ))}
        {geo.ticks.map((tk, i) => <text key={i} x={tk.x} y={H - 6} textAnchor={i === 0 ? "start" : "middle"} className="axis-text">{tk.label}</text>)}
        <BandShape className="proj-band" styleId={chartStyle} hi={geo.hiPts} lo={geo.loPts} y0={H - b} color={C.v} />
        <SideLine styleId={chartStyle} pts={geo.addedPts} y0={H - b} color={C.inv} width={1.4} dash="4 4" />
        <line x1={l} x2={W - r} y1={ty} y2={ty} stroke={C.voo} strokeWidth="1.4" strokeDasharray="6 4" />
        <text x={W - r} y={ty - 6} textAnchor="end" className="axis-text" style={{ fill: C.voo }}>target {compact(target, ccy)}</text>
        {n > 0 && n <= geo.N && <>
          <line x1={geo.X(n)} x2={geo.X(n)} y1={t} y2={H - b} stroke={C.cursor} strokeDasharray="3 3" />
          <text x={geo.X(n) - 5} y={t + 10} textAnchor="end" className="axis-text">goal date</text>
        </>}
        <SeriesShape part="front" styleId={chartStyle} pts={geo.midPts} y0={H - b} color={C.v} width={2.2} />
        {reachIn != null && reachIn > 0 && reachIn <= geo.N && (
          <circle cx={geo.X(reachIn)} cy={ty} r="4.5" fill={C.voo} stroke={C.dotStroke} strokeWidth="2" />
        )}
        {hover != null && <>
          <line x1={geo.X(hover)} x2={geo.X(hover)} y1={t} y2={H - b} stroke={C.cursor} />
          <circle cx={geo.X(hover)} cy={geo.Y(geo.mid[hover].v)} r="3.5" fill={C.v} stroke={C.dotStroke} strokeWidth="2" />
        </>}
      </svg>
    </div>
  );
}

function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
