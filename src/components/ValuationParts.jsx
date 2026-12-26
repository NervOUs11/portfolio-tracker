import { useEffect, useId, useState } from "react";
import { HORIZONS, STEADY } from "../lib/dcf.js";
import { InfoTip, SectionHead, hideTip, showTip } from "./common.jsx";

// What the two methods of the Valuation page are built from: fields, the timeline, the sum, the what-if table and the sources.
export const pc = (v, digits = 1) => +(v * 100).toFixed(digits) + "%";
export const OWN = "ตัวเลขที่คุณใส่เอง";

/** One part of the sum "earnings + terminal value = fair value", worth today, with the fields that drive it. */
export const Term = ({ sign, name, kind, value, children }) => (
  <div className="val-term" role="group" aria-label={name}>
    <div className="val-term-head"><div>{sign && <span className="val-sign">{sign}</span>}{kind && <i className={"pb-swatch " + kind} />}{name}</div><b>{value || "–"}</b></div>
    {children}
  </div>
);

/** "1.1^10" → 1.1 with a raised 10 */
export const powers = sum => sum.split(/\^(\([^)]*\)|\d+)/).map((part, i) => (i % 2 ? <sup key={i}>{part.replace(/[()]/g, "")}</sup> : part));
/** 0.1 → "(1 + 10%)" */
export const up = v => `(1 ${v < 0 ? "−" : "+"} ${pc(Math.abs(v))})`;
/** Short enough for a column of the timeline: 9.67, 16.3, 121 */
export const short = v => (v >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2));

/**
 * Every year as a bar: its outline is that year's amount and its filled part what that is worth today. Then the terminal value.
 * rows: [{ year, growth, flow, value }]; name: what flows ("EPS"); show: number → a column's text; money: → full text
 * steps of the terminal value, one part at a time: [sign, label, value, what it is, is it a result]
 */
export function Timeline({ rows, name, rate, show, money, info, endText, steps }) {
  const top = Math.max(...rows.map(y => y.flow));
  const tip = (e, y) => showTip(e, `<b>Year ${y.year}</b><br>${name}: <b>${money(y.flow)}</b> (${y.growth >= 0 ? "+" : ""}${pc(y.growth)})<br>Worth today: <b>${money(y.value)}</b><br>${money(y.flow)} ÷ ${up(rate)}<sup>${y.year}</sup>`);
  useEffect(() => hideTip, []);
  const row = (label, cell) => <tr><th scope="row" className="left">{label}</th>{rows.map(y => <td key={y.year}>{cell(y)}</td>)}</tr>;
  return (
    <section>
      <SectionHead title="Year by year" infoTitle="Year by year · แต่ละปี" info={info} />
      <div className="panel tl">
        <div>
          <div className="table-wrap">
            <table className={"tl-table" + (rows.length > 5 ? " long" : "")}>
              <thead><tr><th scope="col" className="left">Year</th>{rows.map(y => <th key={y.year} scope="col">{y.year}</th>)}</tr></thead>
              <tbody>
                <tr aria-hidden="true" className="tl-bars"><td />{rows.map(y => (
                  <td key={y.year} onPointerMove={e => tip(e, y)} onPointerDown={e => tip(e, y)} onPointerLeave={hideTip} onPointerCancel={hideTip}>
                    <div className="tl-bar" style={{ height: (y.flow / top) * 100 + "%" }}><i style={{ height: (y.value / y.flow) * 100 + "%" }} /></div>
                  </td>
                ))}</tr>
                {row("Growth", y => pc(y.growth))}
                {row(name, y => show(y.flow))}
                {row("Worth today", y => <b>{show(y.value)}</b>)}
              </tbody>
            </table>
          </div>
          <div className="chart-legend tl-key"><span><i className="eps" />{name} of the year</span><span><i className="worth" />Worth today</span></div>
        </div>
        <div className="tl-end">
          <h3><i className="pb-swatch terminal" />How the terminal value is worked out</h3>
          <p>{endText}</p>
          <ol className="tv" style={{ "--n": steps.length }}>
            {steps.map(([sign, label, value, text, total]) => (
              <li key={label} className={total ? "total" : undefined}>
                {sign && <span className="tv-sign">{sign}</span>}
                <div><span>{label}</span><b>{value}</b><small>{text}</small></div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/** From the parts to the price. rows: [label, text, is it a result]; back: the same for a figure worked out backwards */
export const Sum = ({ rows, back, info, note }) => (
  <section>
    <SectionHead title="Add it up" infoTitle="Add it up · รวมเป็นราคา" info={info} />
    <div className="panel">
      <dl className="val-add">
        {rows.map(([label, v, total], i) => <div key={i} className={total ? "total" : undefined}><dt>{label}</dt><dd>{v}</dd></div>)}
        {back && <div className="back"><dt>{back[0]}</dt><dd>{back[1]}</dd></div>}
      </dl>
      <p className="val-note">{note}</p>
    </div>
  </section>
);

const plain = v => v.toLocaleString("en-US", v >= 1000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Prices for five values of two assumptions. down, across: the values, the third being the one put in; at(down, across) → a price or null */
export const WhatIf = ({ corner, caption, info, down, across, downText, at, price }) => (
  <section>
    <SectionHead title="If the assumptions change" infoTitle="If the assumptions change" info={<p>{info} พื้นเขียวคือสูงกว่าราคาตอนนี้ พื้นแดงคือต่ำกว่า ช่องที่มีกรอบคือตัวเลขที่ใส่อยู่</p>} />
    <div className="panel">
      <p className="val-cap">{caption}</p>
      <div className="table-wrap">
        <table className="year-table val-grid" aria-label={caption}>
          <thead><tr><th className="left">{corner}</th>{across.map((g, i) => <th key={i} scope="col">{pc(g)}</th>)}</tr></thead>
          <tbody>
            {down.map((s, i) => (
              <tr key={i}>
                <th className="left" scope="row">{downText(s)}</th>
                {across.map((g, j) => {
                  const v = at(s, g), side = v == null || !(price > 0) ? "" : v >= price ? "above" : "below";
                  return <td key={j} className={side + (i === 2 && j === 2 ? " now" : "")}>{v == null ? "–" : plain(v)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {price > 0 && <div className="chart-legend val-key"><span><i className="above" />Above the price now</span><span><i className="below" />Below the price now</span></div>}
    </div>
  </section>
);

/** items: [{ title, value, sum, text, from }]: the numbers put in, how each is worked out, from which data and what it means */
export const Sources = ({ items }) => (
  <section>
    <SectionHead title="Where the numbers come from" />
    <div className="val-sources">
      {items.map(s => (
        <div className="card" key={s.title}>
          <div className="val-step-head"><h3>{s.title}</h3><b>{s.value}</b></div>
          {s.sum && <div className="val-sum">{powers(s.sum)}</div>}
          <p>{s.text}</p>
          <p className="val-from"><span>ข้อมูลที่ใช้</span> {s.from}</p>
        </div>
      ))}
    </div>
  </section>
);

export const Limits = ({ children }) => (
  <section>
    <SectionHead title="What this leaves out" />
    <div className="panel val-limits">
      <ul>{children}</ul>
      <p className="val-note">ตัวเลขที่แสดงปัดเศษแล้ว ถ้ากดเครื่องคิดเลขตามอาจต่างเล็กน้อย</p>
    </div>
  </section>
);

/** A number typed in the unit shown (percent unless `scale` says otherwise); only values within the limits are used. */
export function Field({ label, value, onChange, hint, tip, changed, limits, scale = 0.01, digits = 1 }) {
  const [draft, setDraft] = useState(null), id = useId();
  const shown = value == null ? "" : String(+(value / scale).toFixed(digits));
  const parse = s => { const v = s.trim() === "" ? NaN : Number(s) * scale; return v >= limits[0] && v <= limits[1] ? v : null; };
  const bad = draft != null && draft.trim() !== "" && parse(draft) == null;
  return (
    <div className="val-field">
      <div className="val-lab"><label htmlFor={id}>{label}</label><InfoTip title={label}>{tip}</InfoTip></div>
      <input id={id} type="number" step="any" value={draft ?? shown} aria-invalid={bad || undefined}
        onChange={e => { setDraft(e.target.value); const v = parse(e.target.value); if (v != null) onChange(v); }} onBlur={() => setDraft(null)} />
      {bad && <span className="neg">{scale === 0.01 ? `${limits[0] * 100} to ${limits[1] * 100}` : "More than 0"}</span>}
      <span>{hint}</span>
      {/* skipped by Tab, so it goes from field to field; "Reset all" can be reached */}
      {changed && <button type="button" tabIndex={-1} className="link-btn" onClick={() => { setDraft(null); onChange(null); }}>Use default</button>}
    </div>
  );
}

/** The two fields both methods share. */
export const GrowthField = ({ a, start, field }) => (
  <Field label={a.years > STEADY ? `Growth rate, first ${STEADY} years (%)` : "Growth rate (% a year)"} value={a.growth} {...field("growth")}
    hint={start.sales ? <>Last {start.sales.years} years: revenue {pc(start.sales.rate)}{start.profit && <>, net income {pc(start.profit.rate)}</>} a year</> : "No revenue history, so 5% to start"} />
);
export const YearsField = ({ a, setYears }) => (
  <div className="val-field">
    <div className="val-lab"><span id="val-years">Timeframe (years)</span><InfoTip title="Timeframe"><p>จะคาดทีละปีไปกี่ปี หลังจากนั้นคิดรวมเป็น Terminal value ยิ่งไกลยิ่งคาดยาก แต่ยิ่งใกล้ ผลจะยิ่งขึ้นกับ Terminal value</p></InfoTip></div>
    <div className="chart-range seg-sm val-seg" role="group" aria-labelledby="val-years">
      {HORIZONS.map(y => <button key={y} type="button" aria-pressed={a.years === y} className={"cr-btn" + (a.years === y ? " active" : "")} onClick={() => setYears(y)}>{y}</button>)}
    </div>
    <span>Same for every stock</span>
  </div>
);
