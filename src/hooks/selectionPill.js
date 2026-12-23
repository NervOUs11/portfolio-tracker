// Selection highlight that moves between sidebar items, in the way chosen in Settings (MOVES in lib/appearance.js).
// "Pixel wipe": the old highlight breaks up into small blocks while the new one is built from blocks, both
// swept left to right. The other moves are keyframes on the highlight itself.
import { useLayoutEffect } from "react";
import { REDUCED_MOTION } from "./anime.js";

const DURATION = 620;  // ms
const BLOCK = 4;       // px
const SPARKLE = 0.2;   // share of the sweep in which blocks flash a dust colour
const MAX_STEP = 32;   // ms; see the clock in wipe()

const clamp01 = (t) => Math.max(0, Math.min(1, t));
const rectOf = (el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });

function place(pill, r) {
  pill.style.transform = `translate(${r.x}px, ${r.y}px)`;
  pill.style.width = r.w + "px";
  pill.style.height = r.h + "px";
}

/** Blocks covering a rect. `k` (0..1) is when the sweep reaches each one; the noise makes its edge ragged. */
function makeBlocks({ w, h }, dust) {
  const blocks = [];
  for (let y = 0; y < h; y += BLOCK) for (let x = 0; x < w; x += BLOCK) {
    blocks.push({ x, y, k: (x / w) * 0.75 + Math.random() * 0.25, color: dust[(Math.random() * dust.length) | 0] });
  }
  return blocks;
}

/** Fill and left bar (px) close to the same [data-look] of .sel-pill in styles.css; edges and glow appear with the pill. */
function paint(ctx, rect, { rgb, look }, ink) {
  if (look === "solid") return { fill: `rgb(${rgb})`, bar: 0 };
  if (look === "outline") return { fill: `rgba(${rgb},.08)`, bar: 0 };
  if (look === "glow") return { fill: `rgba(${rgb},.22)`, bar: 0 };
  if (look === "line") return { fill: "transparent", bar: 3 };
  if (look === "glass") return { fill: `rgba(${ink},.13)`, bar: 0 };
  const fill = ctx.createLinearGradient(rect.x, 0, rect.x + rect.w, 0);
  fill.addColorStop(0, `rgba(${rgb},.14)`);
  fill.addColorStop(0.7, `rgba(${ink},.06)`);
  return { fill, bar: 2 };
}

function drawSide(ctx, { rect, skin, blocks }, p, appearing, ink) {
  const { fill, bar } = paint(ctx, rect, skin, ink);
  const front = p * (1 + SPARKLE);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 8);
  ctx.clip();
  for (const b of blocks) {
    const z = appearing ? front - b.k : b.k - (front - SPARKLE); // > 0: the block is showing
    if (z <= 0) continue;
    const hot = z < SPARKLE;
    ctx.globalAlpha = hot ? 0.75 : 1;
    ctx.fillStyle = hot ? b.color : fill;
    const size = hot ? BLOCK - 1 : BLOCK;
    ctx.fillRect(rect.x + b.x, rect.y + b.y, size, size);
    if (!hot && bar && b.x === 0) { ctx.fillStyle = `rgb(${skin.rgb})`; ctx.fillRect(rect.x, rect.y + b.y, bar, BLOCK); }
  }
  ctx.restore();
}

/** Plays the wipe on a temporary canvas while the real pill is hidden. Returns a cancel function. */
function wipe(pill, from, to, onDone) {
  const parent = pill.parentNode;
  const top = Math.min(from.rect.y, to.rect.y);
  const w = Math.max(from.rect.x + from.rect.w, to.rect.x + to.rect.w);
  const h = Math.max(from.rect.y + from.rect.h, to.rect.y + to.rect.h) - top;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement("canvas");
  canvas.className = "pill-wipe";
  canvas.width = Math.ceil(w * dpr); canvas.height = Math.ceil(h * dpr);
  canvas.style.cssText = `top:${top}px;width:${w}px;height:${h}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, -top * dpr);

  const ink = getComputedStyle(pill).getPropertyValue("--ink"); // white, or dark on a light theme
  const out = { ...from, blocks: makeBlocks(from.rect, from.skin.dust) };
  const inn = { ...to, blocks: makeBlocks(to.rect, to.skin.dust) };
  const draw = (t) => {
    ctx.clearRect(0, top, w, h);
    drawSide(ctx, out, clamp01(t / 0.6), false, ink);
    drawSide(ctx, inn, clamp01((t - 0.3) / 0.7), true, ink);
  };
  const finish = () => { canvas.remove(); pill.style.visibility = ""; onDone(); };

  pill.style.visibility = "hidden";
  draw(0);
  parent.appendChild(canvas);

  // Switching tabs renders a heavy page that blocks frames. Capping the time added per frame
  // makes the wipe wait for the page instead of skipping ahead.
  let raf, last = null, elapsed = 0;
  const step = (now) => {
    if (last !== null) elapsed += Math.min(MAX_STEP, Math.max(0, now - last));
    last = now;
    if (elapsed >= DURATION) { finish(); return; }
    draw(elapsed / DURATION);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => { cancelAnimationFrame(raf); finish(); };
}

const frame = r => ({ transform: `translate(${r.x}px, ${r.y}px)`, width: r.w + "px", height: r.h + "px" });

/** Plays `move` from one highlight to the other; the pill is already in its new place. Returns a cancel function. */
function play(move, pill, from, to, onDone) {
  if (move === "wipe") return wipe(pill, from, to, onDone);
  const a = from.rect, b = to.rect;
  let anim, ghost = null;
  if (move === "fade") {
    ghost = pill.cloneNode(false); // the old highlight, fading out where it was
    ghost.style.setProperty("--pill", from.skin.rgb);
    place(ghost, a);
    pill.parentNode.insertBefore(ghost, pill);
    ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "ease-out", fill: "forwards" });
    anim = pill.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: "ease-out" });
  } else if (move === "stretch") {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    const both = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
    anim = pill.animate([
      { ...frame(a), easing: "cubic-bezier(.5,0,.2,1)" },
      { ...frame(both), offset: 0.45, easing: "cubic-bezier(.3,0,.1,1)" },
      frame(b),
    ], { duration: 520 });
  } else {
    anim = pill.animate([frame(a), frame(b)], move === "bounce"
      ? { duration: 560, easing: "cubic-bezier(.3,1.7,.5,1)" }
      : { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
  const finish = () => { ghost?.remove(); onDone(); };
  anim.onfinish = finish;
  return () => { anim.onfinish = null; anim.cancel(); finish(); };
}

/**
 * Keeps `pillRef` under the active item and moves it over when the item changes.
 * @param {React.RefObject<Element>} rootRef  positioned parent of both the pill and the items
 * @param {React.RefObject<Element>} pillRef  the .sel-pill element
 * @param {string} selector                   finds the active item inside rootRef
 * @param {{rgb: string, dust: string[], look: string}} skin
 * @param {any[]} deps                        change when the active item (or the layout) changes
 * @param {string} move                       id from MOVES; "none" jumps
 */
export function useSelectionPill(rootRef, pillRef, selector, skin, deps, move = "wipe") {
  useLayoutEffect(() => {
    const pill = pillRef.current;
    const target = rootRef.current?.querySelector(selector);
    if (!pill || !target) return;

    const from = pill._shown; // { target, rect, skin } of the last highlight
    const to = { target, rect: rectOf(target), skin };
    pill._shown = to;
    place(pill, to.rect);

    let cancel = null;
    if (from && from.target !== target && from.rect.w && to.rect.w && move !== "none" && !REDUCED_MOTION) {
      cancel = play(move, pill, from, to, () => { cancel = null; });
    }
    // follow the item when the sidebar is resized, or shown again after the Cash view hid it
    const ro = new ResizeObserver(() => {
      const rect = rectOf(target), old = pill._shown.rect;
      if (rect.x === old.x && rect.y === old.y && rect.w === old.w && rect.h === old.h) return;
      cancel?.();
      pill._shown = { ...to, rect };
      place(pill, rect);
    });
    ro.observe(rootRef.current);
    ro.observe(target);
    return () => { ro.disconnect(); cancel?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
