// Look of the app, chosen in Settings and kept in localStorage (one key per choice, see CHOICES below).
import { loadPref, savePref } from "./portfolio.js";
import { STREAK_THEMES } from "./streakSprites.js";
import { CHART_STYLES } from "./chartStyle.js";
import { SPECIALS, THEMES, themeById } from "./themes.js";

// ---------- Text colours: from the theme (lib/themes.js), or picked one by one in Settings ----------
// css: the variable the stylesheet reads
export const TEXT_COLORS = [
  { id: "text", css: "text", group: "Text", name: "Main text", sample: "1,234.56" },
  { id: "link", css: "link", group: "Text", name: "Links and icons", sample: "Link" },
  { id: "gain", css: "green", group: "Profit and loss", name: "Profit", sample: "+12.34%" },
  { id: "loss", css: "red", group: "Profit and loss", name: "Loss", sample: "-5.67%" },
  { id: "buy", css: "buy", group: "Trades", name: "Buy", tag: true },
  { id: "sell", css: "sell", group: "Trades", name: "Sell", tag: true },
  { id: "split", css: "split", group: "Trades", name: "Split", tag: true },
  { id: "stock", css: "type-stock", group: "Tags", name: "Stock", tag: true },
  { id: "etf", css: "type-etf", group: "Tags", name: "ETF", tag: true },
  { id: "fund", css: "type-fund", group: "Tags", name: "Thai fund", tag: true },
  { id: "crypto", css: "type-crypto", group: "Tags", name: "Crypto", tag: true },
  { id: "tag", css: "tag", group: "Tags", name: "Your own tags", sample: "growth", tag: true },
];
/** The colour in use: the user's own, or else the theme's. */
export const textColor = (look, id) => look.colors[id] ?? themeById(look.theme).colors[id];

function applyTextColors(look) {
  const root = document.documentElement.style;
  const own = (name, value) => (value ? root.setProperty(name, value) : root.removeProperty(name));
  for (const { id, css } of TEXT_COLORS) {
    root.setProperty("--" + css, textColor(look, id));
    own("--u-" + css, look.colors[id]);
  }
  own("--u-label", look.colors.text && rgbOf(look.colors.text).join(",")); // secondary text: fainter steps of the main one
}

/** Changes to make when picking a theme: a highlight colour the user picked themselves is left alone. */
export function themeChanges(look, id) {
  const from = themeById(look.theme), to = themeById(id);
  const colors = ["pfColor", "tabColor"].filter(k => look[k] === from[k]).map(k => [k, to[k]]);
  return [["theme", id], ...colors];
}

// ---------- Font ----------
const FALLBACK = `-apple-system, BlinkMacSystemFont, "Helvetica Neue", "Noto Sans Thai", system-ui, sans-serif`;
// All have Thai letters except Pixelify Sans, where Thai text falls back to the system font.
// Chakra Petch is loaded by index.html, the others from Google Fonts when first needed.
export const FONTS = [
  { id: "chakra", name: "Chakra Petch", builtIn: true },
  { id: "plex", name: "IBM Plex Sans Thai" },
  { id: "noto", name: "Noto Sans Thai" },
  { id: "prompt", name: "Prompt" },
  { id: "kanit", name: "Kanit" },
  { id: "sarabun", name: "Sarabun" },
  { id: "mitr", name: "Mitr" },
  { id: "pixel", name: "Pixelify Sans" },
  { id: "system", name: "System", builtIn: true, stack: FALLBACK },
];
const fontById = id => FONTS.find(f => f.id === id) || FONTS[0];
export const fontStack = f => f.stack || `"${f.name}", ${FALLBACK}`;

const requested = new Set();
export function requestFont(f) {
  if (f.builtIn || requested.has(f.id)) return;
  requested.add(f.id);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${f.name.replace(/ /g, "+")}:wght@400;500;600;700&display=swap`;
  document.head.appendChild(link);
}
function applyFont(id) {
  const f = fontById(id);
  requestFont(f);
  document.documentElement.style.setProperty("--font", fontStack(f));
}

// ---------- Colours of the selected sidebar items ----------
export const COLORS = [
  ["#FF5A36", "Ember"], ["#FF9F0A", "Orange"], ["#FFD60A", "Yellow"], ["#30D158", "Green"],
  ["#40C8E0", "Teal"], ["#0A84FF", "Blue"], ["#BF5AF2", "Purple"], ["#FF375F", "Pink"],
];

const rgbOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

/** Highlight skin for a colour: `rgb` tints the pill, `dust` is the colour and lighter steps of it. */
export function skinOf(hex) {
  const rgb = rgbOf(hex);
  const lighter = k => `rgb(${rgb.map(v => Math.round(v + (255 - v) * k)).join(",")})`;
  // Text on top of the solid colour: black or white, by the colour's luminance
  const [r, g, b] = rgb.map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const on = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.28 ? "#000000" : "#FFFFFF";
  return { rgb: rgb.join(","), on, dust: [hex, lighter(0.35), lighter(0.7), "#FFFFFF"] };
}

// ---------- Materials: the surface of the cards and of the sidebar (CSS: [data-card=…]) ----------
// glass: see-through, so the page gets a soft glow behind it
export const MATERIALS = [
  { id: "solid", name: "Solid" },
  { id: "clear", name: "Clear", glass: true },
  { id: "frosted", name: "Frosted", glass: true },
  { id: "liquid", name: "Liquid", glass: true },
  { id: "satin", name: "Satin" },
  { id: "smoked", name: "Smoked", glass: true },
  { id: "amber", name: "Amber" },
  { id: "pearl", name: "Pearl" },
  { id: "obsidian", name: "Obsidian" },
  { id: "chrome", name: "Chrome" },
  { id: "aluminium", name: "Aluminium" },
];

// ---------- How the selected sidebar item is marked (CSS: [data-look=…]) ----------
export const LOOKS = [
  { id: "tint", name: "Tint" },
  { id: "solid", name: "Solid" },
  { id: "outline", name: "Outline" },
  { id: "glow", name: "Glow" },
  { id: "line", name: "Line" },
  { id: "glass", name: "Glass" },
];

// ---------- Sidebar animation: how the highlight moves (hooks/selectionPill.js) and what it does at rest ----------
export const MOVES = [
  { id: "wipe", name: "Pixel wipe" },
  { id: "slide", name: "Slide" },
  { id: "stretch", name: "Stretch" },
  { id: "bounce", name: "Bounce" },
  { id: "fade", name: "Fade" },
  { id: "none", name: "None" },
];
export const IDLE_FX = [
  { id: "dust", name: "Pixel dust" }, // PixelDust.jsx
  { id: "shine", name: "Shine" },     // CSS: [data-fx=…]
  { id: "breathe", name: "Breathe" },
  { id: "none", name: "None" },
];

// ---------- Font size: multiplies every font size of the stylesheet (charts keep theirs) ----------
export const FONT_SCALE = { min: 85, max: 130, step: 5, def: 100 }; // %

// ---------- Load / save ----------
const oneOf = (list, def = list[0].id) => v => (list.some(x => x.id === v) ? v : def);
const color = def => v => (/^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : def);
// choice → [localStorage key, stored value → valid value]
const CHOICES = {
  theme: ["theme", oneOf(THEMES)],
  special: ["specialTheme", oneOf(SPECIALS)],
  // only the text colours the user picked: { gain: "#…" }; the others follow the theme
  colors: ["textColors", v => Object.fromEntries(TEXT_COLORS.map(({ id }) => [id, color(null)(v?.[id])]).filter(([, hex]) => hex))],
  pfColor: ["portfolioColor", color("#30D158")],
  pfLook: ["portfolioLook", oneOf(LOOKS)],
  tabColor: ["tabColor", color("#FF5A36")],
  tabLook: ["tabLook", oneOf(LOOKS)],
  move: ["sidebarMove", oneOf(MOVES)],
  idleFx: ["sidebarIdleFx", oneOf(IDLE_FX)],
  sideMaterial: ["sidebarMaterial", oneOf(MATERIALS)],
  material: ["cardMaterial", oneOf(MATERIALS)],
  font: ["uiFont", oneOf(FONTS)],
  fontScale: ["fontScale", v => (v >= FONT_SCALE.min && v <= FONT_SCALE.max ? +v : FONT_SCALE.def)],
  chart: ["chartStyle", oneOf(CHART_STYLES)],
  streak: ["streakStyle", v => ({ up: oneOf(STREAK_THEMES)(v?.up), down: oneOf(STREAK_THEMES)(v?.down) })],
};
export const loadAppearance = () =>
  Object.fromEntries(Object.entries(CHOICES).map(([k, [key, valid]]) => [k, valid(loadPref(key, null))]));
export const saveChoice = (k, value) => savePref(CHOICES[k][0], value);

/** The choices that live on <html>; the rest are passed to the components that use them. */
export function applyAppearance(look) {
  const { theme, font, fontScale, material, chart } = look;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.scheme = themeById(theme).scheme || "dark";
  applyTextColors(look);
  applyFont(font);
  document.documentElement.style.setProperty("--fs", fontScale / 100);
  document.documentElement.dataset.card = material;
  document.documentElement.dataset.chart = chart;
}
