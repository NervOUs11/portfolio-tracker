// Export an on-screen SVG chart as a PNG: title + subtitle on top, the chart, then a legend.
// Styles that come from the stylesheet (fonts, CSS-variable colours, classes) are copied inline
// onto a clone so the SVG renders the same on its own inside an <img>.

const STYLE_PROPS = [
  "fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-dashoffset", "stroke-opacity",
  "stroke-linecap", "stroke-linejoin", "opacity", "font-family", "font-size", "font-weight", "letter-spacing",
  "text-anchor", "dominant-baseline", "visibility", "stop-color", "stop-opacity",
];
// A canvas can't read CSS variables, so "var(--x)" is looked up where the chart is (a dark card on a light
// theme has its own colours); other colours pass through
const cssColor = (el, c) => {
  const name = /^var\((--[\w-]+)\)$/.exec(c)?.[1];
  return name ? getComputedStyle(el).getPropertyValue(name).trim() : c;
};
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", "Noto Sans Thai", sans-serif';

function inlineStyles(src, dst) {
  const cs = getComputedStyle(src);
  const style = STYLE_PROPS.map(p => `${p}:${cs.getPropertyValue(p)}`).join(";");
  dst.setAttribute("style", style);
  dst.removeAttribute("class");
  for (let i = 0; i < src.children.length; i++) inlineStyles(src.children[i], dst.children[i]);
}

function svgToImage(svg, width, height) {
  const clone = svg.cloneNode(true);
  inlineStyles(svg, clone);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", width);
  clone.setAttribute("height", height);
  clone.style.transform = "none"; // drop any running entrance animation on the root
  clone.style.overflow = "visible";
  const xml = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("could not render the chart")); };
    img.src = url;
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const today = () => new Date().toISOString().slice(0, 10);
export const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * svg:      the <svg> element on screen
 * title / subtitle: text drawn above the chart
 * legend:   [{ color, label, value? }] drawn below, in columns
 * width:    output width in CSS px (height follows the SVG's aspect ratio); rendered at 2×
 */
export async function exportSvgPng({ svg, title, subtitle, legend = [], filename, width = 900, chartWidth }) {
  const [BG, TEXT, MUTED] = ["var(--panel)", "var(--text)", "var(--muted)"].map(c => cssColor(svg, c));
  const vb = svg.viewBox?.baseVal;
  const ratio = vb && vb.width ? vb.height / vb.width : svg.clientHeight / svg.clientWidth;
  const cw = chartWidth || width - 48, ch = Math.round(cw * ratio);
  const img = await svgToImage(svg, cw, ch);

  const pad = 24, headH = subtitle ? 64 : 44;
  const colW = Math.min(280, (width - pad * 2)), cols = Math.max(1, Math.floor((width - pad * 2) / colW));
  const rows = Math.ceil(legend.length / cols), legendH = legend.length ? rows * 24 + 16 : 0;
  const height = pad + headH + ch + legendH + pad;

  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale; canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.fillStyle = BG; ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = TEXT; ctx.font = `600 18px ${FONT}`; ctx.textBaseline = "top";
  ctx.fillText(title, pad, pad);
  if (subtitle) { ctx.fillStyle = MUTED; ctx.font = `400 13px ${FONT}`; ctx.fillText(subtitle, pad, pad + 28); }

  ctx.drawImage(img, (width - cw) / 2, pad + headH, cw, ch);

  const ly = pad + headH + ch + 16;
  legend.forEach((l, i) => {
    const col = Math.floor(i / rows), row = i % rows;
    const x = pad + col * colW, y = ly + row * 24;
    ctx.fillStyle = cssColor(svg, l.color); ctx.beginPath(); ctx.arc(x + 5, y + 8, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = TEXT; ctx.font = `400 13px ${FONT}`; ctx.textAlign = "left";
    ctx.fillText(l.label, x + 16, y + 1);
    if (l.value) { ctx.fillStyle = MUTED; ctx.textAlign = "right"; ctx.fillText(l.value, x + colW - 16, y + 1); ctx.textAlign = "left"; }
  });

  const blob = await new Promise(r => canvas.toBlob(r, "image/png"));
  downloadBlob(blob, filename);
}
