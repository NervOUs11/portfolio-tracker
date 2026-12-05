// anime.js v4 + React glue.
// - useAnime(): runs an animation setup inside a createScope() bound to a ref, and reverts it
//   on cleanup / dependency change (the pattern the anime.js docs recommend for React).
// - Respects the OS "reduce motion" setting: animations are skipped entirely.
import { useLayoutEffect, useRef } from "react";
import { animate, createScope } from "animejs";

export const REDUCED_MOTION =
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * @param {React.RefObject<Element>} rootRef  scope root; selectors in setup resolve inside it
 * @param {(root: Element) => void} setup     create animations here
 * @param {any[]} deps                        re-run when these change
 * @param {boolean} [enabled=true]            skip (e.g. page not visible)
 */
export function useAnime(rootRef, setup, deps, enabled = true) {
  useLayoutEffect(() => {
    if (!enabled || REDUCED_MOTION || !rootRef.current) return;
    const scope = createScope({ root: rootRef }).add(() => setup(rootRef.current));
    return () => scope.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled]);
}

/** Tween a number from its previous value (0 on first show) to `value`, writing formatted text. */
export function useCountUp(ref, value, format, { duration = 1100, enabled = true } = {}) {
  const shown = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || value == null || !isFinite(value)) return;
    if (!enabled || REDUCED_MOTION) { el.textContent = format(value); shown.current = value; return; }
    const obj = { v: shown.current };
    const anim = animate(obj, {
      v: value, duration, ease: "outExpo",
      onUpdate: () => { el.textContent = format(obj.v); shown.current = obj.v; },
      onComplete: () => { el.textContent = format(value); shown.current = value; },
    });
    return () => anim.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, enabled]);
}

// Shared motion presets
export const EASE_OUT = "outQuart";
export const fadeUp = (extra = {}) => ({
  opacity: { from: 0, to: 1 }, y: { from: 14, to: 0 }, duration: 520, ease: EASE_OUT, ...extra,
});
