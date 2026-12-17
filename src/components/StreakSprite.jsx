import { STREAK_THEMES } from "../lib/streakSprites.js";

// ---------- Drawing ----------
const cache = new Map(); // sprite → { paths, fit }
function shapeOf(sprite) {
  if (cache.has(sprite)) return cache.get(sprite);
  const colors = sprite.colors.split(" ");
  const letter = i => String.fromCharCode(i < 26 ? 97 + i : 39 + i); // a–z, then A–Z
  const paths = colors.map((fill, i) => {
    const ch = letter(i);
    let d = "";
    sprite.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== ch) continue;
        let w = 1;
        while (row[x + w] === ch) w++;
        d += `M${x} ${y}h${w}v1h-${w}z`;
        x += w - 1;
      }
    });
    return { fill, d };
  });
  // Square box around the drawing, so small subjects (a spark, a droplet) fill a small circle
  let x0 = 24, x1 = 0, y0 = 24, y1 = 0;
  sprite.rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === ".") return;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }));
  const size = Math.max(x1 - x0, y1 - y0);
  const shape = { paths, fit: `${(x0 + x1 - size) / 2} ${(y0 + y1 - size) / 2} ${size} ${size}` };
  cache.set(sprite, shape);
  return shape;
}

/** The sprite for a run of `days` days in direction `dir` (1 | -1), e.g. for its name. */
export function streakSprite(style, dir, days) {
  const side = dir > 0 ? "up" : "down";
  const theme = STREAK_THEMES.find(t => t.id === style[side]) || STREAK_THEMES[0];
  const { levels } = theme[side];
  return levels[Math.min(Math.max(days, 1), levels.length) - 1];
}

/** `fit` crops the empty margin. Decorative: the text next to it says the same. */
export default function StreakSprite({ sprite, fit = false, className }) {
  const s = shapeOf(sprite);
  return (
    <svg className={className} viewBox={fit ? s.fit : "0 0 24 24"} shapeRendering="crispEdges" aria-hidden="true">
      {s.paths.map(p => <path key={p.fill} fill={p.fill} d={p.d} />)}
    </svg>
  );
}
