// The scene between the Portfolio and Insight modes: a split-flap board, as in stations and old stock exchanges. The page
// fades out, the letters flip from the old mode's name to the new one, and the new page fades in. A click skips the flipping.
import { REDUCED_MOTION } from "./anime.js";

// ms. The mode changes once every letter has landed: showing the new page can hold up frames for a moment, which can't be
// seen on a still board.
const COVERED = 180, START = 160, STAGGER = 35, FLIP = 80, FLIPS = 5;
const SWAP = 880, CLEAR = 1060, END = 1300;
const MAX_STEP = 64;   // ms added per frame at most, so a slow render of the new page does not skip the scene
const RESCUE = 2500;   // ms after which the mode changes even if no frame was drawn (window in the background)

const NAMES = { portfolio: "PORTFOLIO", insight: " INSIGHT " }; // same length: one flap per letter
const PASSING = "AQZ7MXK3R8";                                  // letters that go by in between

const clamp01 = t => Math.max(0, Math.min(1, t));

let running = null; // finishes the scene on screen at once

/**
 * Plays the scene towards `mode` and calls `swap` while the board covers the window (at once when motion is off).
 * @param {"portfolio" | "insight"} mode
 * @param {{ swap: () => void, off?: boolean }} options
 */
export function playModeSwitch(mode, { swap, off = false }) {
  running?.();
  if (off || REDUCED_MOTION || document.hidden) { swap(); return; }

  const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement("canvas");
  canvas.className = "mode-scene";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = Math.ceil(w * dpr); canvas.height = Math.ceil(h * dpr);
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // The theme's own colours. Canvas can't read var(), so the browser works them out first
  const style = getComputedStyle(canvas);
  const themed = name => { canvas.style.color = `var(${name})`; return style.color; };
  const base = themed("--bg"), upperFill = themed("--panel"), lowerFill = themed("--panel-2"), edge = themed("--border");
  const passing = themed("--muted"), landed = themed("--chart-main");
  const shade = 0.45 * (parseFloat(style.getPropertyValue("--shade")) || 1); // lighter shadows in the light themes

  const to = NAMES[mode], from = NAMES[mode === "insight" ? "portfolio" : "insight"];
  const pitch = Math.min(64, Math.floor((w - 32) / to.length)), gap = Math.max(3, Math.round(pitch * 0.09));
  const fw = pitch - gap, half = Math.round(pitch * 0.72), radius = Math.max(3, pitch * 0.09);
  const left = Math.round((w - pitch * to.length + gap) / 2), mid = Math.round(h / 2);
  ctx.font = `600 ${Math.round(pitch * 0.86)}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
  ctx.textAlign = "center";
  const cap = ctx.measureText("H").actualBoundingBoxAscent; // centres the capitals on the hinge

  /** Upper or lower half of a flap with its letter, squeezed towards the hinge by `k` (1 = flat). */
  const flap = (x, upper, letter, k, color) => {
    if (k <= 0.01) return;
    ctx.save();
    ctx.translate(x, mid); ctx.scale(1, k);
    ctx.beginPath();
    ctx.roundRect(0, upper ? -half : 0, fw, half, upper ? [radius, radius, 0, 0] : [0, 0, radius, radius]);
    ctx.clip();
    ctx.fillStyle = upper ? upperFill : lowerFill; ctx.fillRect(0, -half, fw, half * 2);
    ctx.fillStyle = color; ctx.fillText(letter, fw / 2, cap / 2);
    ctx.fillStyle = `rgba(0,0,0,${shade * (1 - k)})`; ctx.fillRect(0, -half, fw, half * 2); // darker as it turns away
    ctx.restore();
  };

  const draw = ms => {
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < to.length; i++) {
      const turns = Math.max(0, Math.min(FLIPS, (ms - START - i * STAGGER) / FLIP));
      const n = Math.floor(turns), z = (turns - n) ** 1.5; // falls faster towards the end
      const letter = k => (k <= 0 ? from[i] : k >= FLIPS ? to[i] : PASSING[(i * 3 + k) % PASSING.length]);
      const ink = k => (k >= FLIPS ? landed : passing);
      const x = left + i * pitch;
      flap(x, true, letter(n + (z > 0 ? 1 : 0)), 1, ink(n + (z > 0 ? 1 : 0)));
      flap(x, false, letter(n), 1, ink(n));
      if (z > 0 && z < 0.5) flap(x, true, letter(n), 1 - 2 * z, ink(n));
      else if (z >= 0.5) flap(x, false, letter(n + 1), 2 * z - 1, ink(n + 1));
      ctx.fillStyle = base; ctx.fillRect(x, mid - 1, fw, 2); // hinge
      ctx.strokeStyle = edge; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(x + 0.5, mid - half + 0.5, fw - 1, half * 2 - 1, radius); ctx.stroke();
    }
    canvas.style.opacity = ms > CLEAR ? 1 - clamp01((ms - CLEAR) / (END - CLEAR)) : clamp01(ms / COVERED);
  };

  let raf = 0, last = null, elapsed = 0, swapped = false;
  const change = () => { if (!swapped) { swapped = true; swap(); } };
  const finish = () => {
    cancelAnimationFrame(raf); clearTimeout(rescue);
    if (running === finish) running = null;
    canvas.remove();
    change();
  };
  const rescue = setTimeout(finish, RESCUE);
  running = finish;
  canvas.addEventListener("pointerdown", () => { if (elapsed >= COVERED) elapsed = Math.max(elapsed, SWAP); });

  draw(0);
  const step = now => {
    if (last !== null) elapsed += Math.min(MAX_STEP, Math.max(0, now - last));
    last = now;
    if (elapsed >= END) { finish(); return; }
    draw(elapsed);
    raf = requestAnimationFrame(step);
    if (elapsed >= SWAP) change();
  };
  raf = requestAnimationFrame(step);
}
