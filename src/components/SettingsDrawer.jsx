import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { STREAK_THEMES } from "../lib/streakSprites.js";
import { SPECIALS, THEMES, themeById } from "../lib/themes.js";
import { themeChanges, TEXT_COLORS, textColor, FONTS, FONT_SCALE, COLORS, LOOKS, MATERIALS, MOVES, IDLE_FX, fontStack, requestFont, skinOf } from "../lib/appearance.js";
import { SamplePacks } from "./VendingMachine.jsx";
import { SampleCards } from "./PokerTable.jsx";
import { Drawer, InfoTip } from "./common.jsx";
import { REDUCED_MOTION } from "../hooks/anime.js";
import { useSelectionPill } from "../hooks/selectionPill.js";
import PixelDust from "./PixelDust.jsx";
import StreakSprite from "./StreakSprite.jsx";
import { CHART_STYLES } from "../lib/chartStyle.js";
import PieSlices from "./PieRing.jsx";
import SeriesShape, { BarShape } from "./SeriesShape.jsx";

const TABS = [["theme", "Theme"], ["colors", "Colors"], ["sidebar", "Sidebar"], ["cards", "Cards"], ["text", "Text"], ["charts", "Charts"], ["streak", "Streak"]];

/** Every change applies and is saved at once; the app stays visible next to the drawer as the preview. */
export default function SettingsDrawer({ onClose, tab, setTab, look, onChange }) {
  const set = k => value => onChange(k, value);
  return (
    <Drawer title="Settings" onClose={onClose} className="drawer-wide settings-drawer">
      <p className="set-note">Saved automatically in this browser.</p>
      <div className="chart-range set-tabs" role="tablist" aria-label="Settings">
        {TABS.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={"cr-btn" + (tab === k ? " active" : "")}
            onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === "theme" && <>
        <ThemePicker value={look.theme} onChange={id => themeChanges(look, id).forEach(([k, v]) => onChange(k, v))} />
        <SpecialPicker value={look.special} onChange={set("special")} />
      </>}
      {tab === "colors" && <TextColors look={look} onChange={set("colors")} />}
      {tab === "sidebar" && <>
        <ColorPicker title="Selected portfolio color" name="pf-color" theme={look.theme} value={look.pfColor} onChange={set("pfColor")} />
        <LookPicker title="Selected portfolio style" name="pf-look" color={look.pfColor} value={look.pfLook} onChange={set("pfLook")} />
        <ColorPicker title="Selected menu color" name="tab-color" theme={look.theme} value={look.tabColor} onChange={set("tabColor")} />
        <LookPicker title="Selected menu style" name="tab-look" color={look.tabColor} value={look.tabLook} onChange={set("tabLook")} />
        <MovePicker look={look} onChange={set("move")} />
        <IdlePicker look={look} onChange={set("idleFx")} />
        {REDUCED_MOTION && <p className="set-note">Reduce motion is on in your system settings, so the sidebar does not animate.</p>}
        <MaterialPicker title="Sidebar surface" name="side-material" value={look.sideMaterial} onChange={set("sideMaterial")} />
      </>}
      {tab === "cards" && <MaterialPicker title="Card surface" name="card-material" value={look.material} onChange={set("material")} />}
      {tab === "text" && <TextSettings look={look} set={set} />}
      {tab === "charts" && <>
        <SamplePicker title="Chart style" name="chart-style" options={CHART_STYLES} value={look.chart} onChange={set("chart")}
          sample={id => <ChartSample styleId={id} />} />
        <p className="set-note">Changes every chart: allocation, portfolio value, drawdown, ticker prices, dividends, goals, heatmaps, Insight and Valuation.
          On long ranges Pixel draws one closing value per few days; the tooltip still shows every day.</p>
      </>}
      {tab === "streak" && <StreakSettings value={look.streak} onChange={set("streak")} />}
    </Drawer>
  );
}

const SWATCHES = ["--bg", "--panel", "--accent", "--accent-2", "--text"];

function ThemePicker({ value, onChange }) {
  return (
    <fieldset className="set-sec">
      <legend>Theme</legend>
      {[["Dark", t => t.scheme !== "light"], ["Light", t => t.scheme === "light"]].map(([kind, has]) => <Fragment key={kind}>
        <div className="set-theme-kind">{kind}</div>
        <div className="set-themes">
          {THEMES.filter(has).map(t => (
            <label key={t.id} className={"set-theme" + (value === t.id ? " on" : "")} data-theme={t.id} data-scheme={t.scheme}
              style={{ "--text": t.colors.text, "--link": t.colors.link }}>
              <input type="radio" name="theme" checked={value === t.id} onChange={() => onChange(t.id)} />
              <span className="theme-face">
                <span><b>{t.name}</b><br /><small>{t.note}</small></span>
                <span className="theme-pl"><span style={{ color: t.colors.gain }}>+12.34%</span><span style={{ color: t.colors.loss }}>-5.67%</span></span>
                <span className="theme-dots">{SWATCHES.map(v => <i key={v} style={{ background: `var(${v})` }} />)}</span>
              </span>
            </label>
          ))}
        </div>
      </Fragment>)}
      <p className="set-note">Also changes the sidebar highlight and text colors, except the ones you picked yourself.</p>
    </fieldset>
  );
}

/** Extras on top of the theme, whichever it is: off, or one of them. */
function SpecialPicker({ value, onChange }) {
  return (
    <fieldset className="set-sec">
      <legend>Special</legend>
      {SPECIALS.filter(s => s.id !== "none").map(s => (
        <label key={s.id} className={"set-special" + (value === s.id ? " on" : "")}>
          <input type="checkbox" checked={value === s.id} onChange={e => onChange(e.target.checked ? s.id : "none")} />
          <span><b>{s.name}</b><small>{s.note}</small></span>
          {s.id === "poker" ? <SampleCards /> : <SamplePacks />}
        </label>
      ))}
      <p className="set-note">Goes on top of the theme you picked, and keeps its colors.</p>
    </fieldset>
  );
}

/** One picker per text colour. `look.colors` holds only the picked ones, so the rest keep following the theme. */
function TextColors({ look, onChange }) {
  const own = look.colors;
  const reset = id => onChange(Object.fromEntries(Object.entries(own).filter(([k]) => k !== id)));
  const groups = [...new Set(TEXT_COLORS.map(c => c.group))];
  return <>
    <p className="set-note">Colors follow the theme until you pick your own; yours stay when the theme changes.</p>
    {groups.map(g => (
      <fieldset key={g} className="set-sec">
        <legend>{g}</legend>
        <div className="set-tints">
          {TEXT_COLORS.filter(c => c.group === g).map(c => {
            const hex = textColor(look, c.id);
            return (
              <div key={c.id} className="set-tint">
                <label>
                  <input type="color" value={hex.toLowerCase()} onChange={e => onChange({ ...own, [c.id]: e.target.value.toUpperCase() })} />
                  <span>{c.name}</span>
                  <span className={"tint-sample" + (c.tag ? " asset-badge" : "")} aria-hidden="true"
                    style={{ color: hex, background: c.tag ? hex + "29" : undefined }}>{c.sample || c.name}</span>
                </label>
                {own[c.id] && <button type="button" onClick={() => reset(c.id)} aria-label={`Reset ${c.name} to the theme's color`}>Reset</button>}
              </div>
            );
          })}
        </div>
      </fieldset>
    ))}
    <div className="set-sec">
      <button type="button" className="guide-btn" disabled={!Object.keys(own).length} onClick={() => onChange({})}>Reset all to the theme</button>
    </div>
  </>;
}

const PIE_SAMPLE = [[38, "#0A84FF"], [26, "#30D158"], [18, "#FF9F0A"], [11, "#BF5AF2"], [7, "#FF375F"]]
  .reduce((out, [pct, color]) => [...out, { name: color, pct, color, offset: out.length ? out.at(-1).offset - out.at(-1).pct : 25 }], []);
const LINE_SAMPLE = Array.from({ length: 48 }, (_, i) => [5 + i * 140 / 47, 60 - i * 0.85 - 9 * Math.sin(i / 4.2) - 4 * Math.sin(i / 1.7)]);

function ChartSample({ styleId }) {
  return (
    <span className="chart-sample">
      <svg className="donut-svg" viewBox="0 0 42 42"><PieSlices styleId={styleId} slices={PIE_SAMPLE} /></svg>
      <svg viewBox="0 0 70 80">
        {[26, 48, 38, 64].map((h, i) => <BarShape key={i} styleId={styleId} cx={10 + i * 17} y0={76} h={h} w={12} slot={17} color="#30D158" />)}
      </svg>
      <svg viewBox="0 0 150 80">
        {["back", "front"].map(part => <SeriesShape key={part} part={part} styleId={styleId} pts={LINE_SAMPLE} y0={76} color="var(--chart-main)" width={2.2} scale={0.8} />)}
      </svg>
    </span>
  );
}

function TextSettings({ look, set }) {
  useEffect(() => { FONTS.forEach(requestFont); }, []); // each name is written in its own font
  return <>
    <fieldset className="set-sec">
      <legend>Font size</legend>
      <div className="set-size">
        <input type="range" min={FONT_SCALE.min} max={FONT_SCALE.max} step={FONT_SCALE.step} value={look.fontScale}
          onChange={e => set("fontScale")(+e.target.value)} aria-label="Font size" aria-valuetext={look.fontScale + "%"} />
        <output>{look.fontScale}%</output>
        <button type="button" className="guide-btn" disabled={look.fontScale === FONT_SCALE.def} onClick={() => set("fontScale")(FONT_SCALE.def)}>Reset</button>
      </div>
    </fieldset>
    <fieldset className="set-sec">
      <legend>Font</legend>
      <div className="set-fonts">
        {FONTS.map(f => (
          <label key={f.id} className={"set-font" + (look.font === f.id ? " on" : "")} style={{ fontFamily: fontStack(f) }}>
            <input type="radio" name="ui-font" checked={look.font === f.id} onChange={() => set("font")(f.id)} />
            <span>{f.name}<small>พอร์ตหุ้น 1,234.56</small></span>
          </label>
        ))}
      </div>
    </fieldset>
  </>;
}

function StreakSettings({ value, onChange }) {
  return [["up", "Streak pictures · days up"], ["down", "Streak pictures · days down"]].map(([side, title]) => (
      <fieldset key={side} className="set-sec">
        <legend>{title}{side === "up" && <InfoTip title="Streak pictures">
          <p>รูปในการ์ด <b>Streak</b> หน้า Performance เลือกแยกขาขึ้นกับขาลงได้</p>
          <p>ติดกันเพิ่ม 1 วัน = ขยับไป 1 level · ตั้งแต่ <b>7 วัน</b>ขึ้นไปใช้รูปสุดท้าย · เปลี่ยนทิศแล้วเริ่ม level 1 ใหม่</p>
        </InfoTip>}</legend>
        {STREAK_THEMES.map(t => (
          <label key={t.id} className={"style-opt" + (value[side] === t.id ? " on" : "")}>
            <input type="radio" name={"streak-" + side} checked={value[side] === t.id}
              onChange={() => onChange({ ...value, [side]: t.id })} />
            <span className="style-name">{t[side].name}<small>{t[side].th}</small></span>
            <span className="style-levels">
              {t[side].levels.map((s, i) => (
                <span key={s.name} title={`${i === 6 ? "7+ days" : i ? i + 1 + " days" : "1 day"}: ${s.name}`}><StreakSprite sprite={s} /></span>
              ))}
            </span>
          </label>
        ))}
      </fieldset>
    ));
}

function SamplePicker({ title, name, options, value, onChange, sample }) {
  return (
    <fieldset className="set-sec">
      <legend>{title}</legend>
      <div className="set-samples">
        {options.map(o => (
          <label key={o.id} className={"set-sample" + (value === o.id ? " on" : "")}>
            <input type="radio" name={name} checked={value === o.id} onChange={() => onChange(o.id)} />
            {sample(o.id, o)}<span>{o.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function MovePicker({ look, onChange }) {
  const skin = useMemo(() => ({ ...skinOf(look.tabColor), look: look.tabLook }), [look.tabColor, look.tabLook]);
  return (
    <fieldset className="set-sec">
      <legend>Animation when switching</legend>
      <div className="set-samples set-moves">
        {MOVES.map(o => <MoveOption key={o.id} option={o} skin={skin} on={look.move === o.id} onPick={() => onChange(o.id)} />)}
      </div>
    </fieldset>
  );
}

/** Two rows with the real highlight, which moves to the other row on hover and when picked. */
function MoveOption({ option, skin, on, onPick }) {
  const [row, setRow] = useState(0);
  const root = useRef(null), pill = useRef(null);
  useSelectionPill(root, pill, ".on", skin, [row, skin], option.id);
  const flip = () => setRow(r => 1 - r);
  return (
    <label className={"set-sample" + (on ? " on" : "")} onPointerEnter={flip}>
      <input type="radio" name="side-move" checked={on} onChange={() => { onPick(); flip(); }} />
      <span className="move-demo" ref={root}>
        <span className="sel-pill" ref={pill} data-look={skin.look} style={{ "--pill": skin.rgb }} />
        {[0, 1].map(i => <i key={i} className={row === i ? "on" : ""} />)}
      </span>
      <span>{option.name}</span>
    </label>
  );
}

function IdlePicker({ look, onChange }) {
  const skin = useMemo(() => skinOf(look.tabColor), [look.tabColor]);
  return (
    <fieldset className="set-sec">
      <legend>Effect on the selected item</legend>
      <div className="set-mats">
        {IDLE_FX.map(o => (
          <label key={o.id} className={"set-mat" + (look.idleFx === o.id ? " on" : "")}>
            <input type="radio" name="side-fx" checked={look.idleFx === o.id} onChange={() => onChange(o.id)} />
            <span className="fx-demo" style={{ color: look.tabLook === "solid" ? skin.on : undefined }}>
              <span className="sel-pill" data-look={look.tabLook} data-fx={o.id} style={{ "--pill": skin.rgb }}>{o.id === "dust" && <PixelDust palette={skin.dust} />}</span>
              <span>{o.name}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function LookPicker({ title, name, color, value, onChange }) {
  const skin = skinOf(color);
  return (
    <fieldset className="set-sec">
      <legend>{title}</legend>
      <div className="set-mats">
        {LOOKS.map(o => (
          <label key={o.id} className={"set-mat" + (value === o.id ? " on" : "")}>
            <input type="radio" name={name} checked={value === o.id} onChange={() => onChange(o.id)} />
            <span className="look-face" data-look={o.id} style={{ "--pill": skin.rgb, color: o.id === "solid" ? skin.on : undefined }}>{o.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ColorPicker({ title, name, theme, value, onChange }) {
  const t = themeById(theme);
  const own = [[t.pfColor, t.name + " 1"], [t.tabColor, t.name + " 2"]].filter(([hex]) => !COLORS.some(([c]) => c === hex));
  const colors = [...COLORS, ...own]; // the presets and the theme's own pair
  const custom = !colors.some(([hex]) => hex === value);
  return (
    <fieldset className="set-sec">
      <legend>{title}</legend>
      <div className="set-colors">
        {colors.map(([hex, label]) => (
          <label key={hex} className={"set-color" + (value === hex ? " on" : "")} style={{ "--c": hex }} title={label}>
            <input type="radio" name={name} checked={value === hex} onChange={() => onChange(hex)} aria-label={label} />
          </label>
        ))}
        <label className={"set-custom" + (custom ? " on" : "")}>
          <input type="color" value={value.toLowerCase()} onChange={e => onChange(e.target.value.toUpperCase())} />
          Custom
        </label>
      </div>
    </fieldset>
  );
}

function MaterialPicker({ title, name, value, onChange }) {
  return (
    <fieldset className="set-sec">
      <legend>{title}</legend>
      <div className="set-mats">
        {MATERIALS.map(m => (
          <label key={m.id} className={"set-mat" + (value === m.id ? " on" : "")} data-glass={m.glass ? "" : undefined}>
            <input type="radio" name={name} checked={value === m.id} onChange={() => onChange(m.id)} />
            <span className="mat-face" data-card={m.id}>{m.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
