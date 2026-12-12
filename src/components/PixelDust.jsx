// Pixel dust: tiny square particles that drift and twinkle inside their parent.
// Fills the nearest positioned ancestor (absolute, inset 0) and ignores the pointer.
// - palette:  colours the pixels are picked from
// - density:  pixels per 1000 px² of area kept alive at once
import { useEffect, useRef } from "react";
import { REDUCED_MOTION } from "../hooks/anime.js";

export const DUST_GREEN = ["#30D158", "#7CF29A", "#C9FFD6", "#FFFFFF"];
export const DUST_YELLOW = ["#FFD60A", "#FFE866", "#FFF6C2", "#FFFFFF"];
export const DUST_EMBER = ["#FF5A36", "#FF8A5C", "#FFD2BF", "#FFFFFF"];

const GRID = 2; // positions snap to a 2px grid so pixels stay crisp

export default function PixelDust({ palette = DUST_GREEN, density = 1.4, opacity = 0.85 }) {
  const canvasRef = useRef(null);
  const stateRef = useRef({ parts: [], w: 0, h: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const st = stateRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const { width, height } = canvas.getBoundingClientRect();
      st.w = width; st.h = height;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const spawn = () => {
      const life = 1200 + Math.random() * 1800;
      return {
        x: Math.random() * st.w,
        y: st.h * (0.35 + Math.random() * 0.75),
        vx: (Math.random() - 0.3) * 8,   // slight drift to the right
        vy: -(3 + Math.random() * 8),    // float upward
        size: Math.random() < 0.18 ? 2 * GRID : GRID,
        color: palette[(Math.random() * palette.length) | 0],
        age: Math.random() * life * 0.6,
        life,
        flicker: Math.random() * Math.PI * 2,
      };
    };

    const draw = (dt) => {
      const target = Math.max(4, Math.round((st.w * st.h / 1000) * density));
      while (st.parts.length < target) st.parts.push(spawn());

      ctx.clearRect(0, 0, st.w, st.h);
      const next = [];
      for (const p of st.parts) {
        p.age += dt * 1000;
        if (p.age >= p.life) { if (next.length < target) next.push(spawn()); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= 0.985;
        const t = p.age / p.life;
        // fade in, hold, fade out; stepped so it reads as pixel-art twinkle, not smooth glow
        const env = t < 0.15 ? t / 0.15 : t > 0.7 ? (1 - t) / 0.3 : 1;
        const tw = 0.55 + 0.45 * Math.sin(p.age / 90 + p.flicker);
        const a = Math.round(env * tw * 4) / 4;
        if (a > 0) {
          ctx.globalAlpha = a * opacity;
          ctx.fillStyle = p.color;
          const s = p.size;
          ctx.fillRect(Math.round(p.x / GRID) * GRID, Math.round(p.y / GRID) * GRID, s, s);
        }
        next.push(p);
      }
      st.parts = next;
    };

    if (REDUCED_MOTION) { draw(0); return () => ro.disconnect(); }

    let raf, last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      draw(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [palette, density, opacity]);

  return <canvas ref={canvasRef} className="pixel-dust" aria-hidden="true" />;
}
