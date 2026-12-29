// The card styles of the Poker extra. A card is a 100 × 140 box; what is drawn here is its upper half (y 8 to 62), which the
// card shows a second time upside down, as on real cards. Everything is SVG as text made from constants only: names of
// holdings never go through here (components/PokerTable.jsx writes them).
import { JOKER } from "./poker.js";

// ---- Shapes ----
const path = (d, fill = "none", stroke, w = 1) => `<path d="${d}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"` : ""}/>`;
const dot = (x, y, r, fill = "none", stroke, w = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${w}"` : ""}/>`;
const oval = (x, y, a, b, fill, stroke, w = 1) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${w}"` : ""}/>`;
const turn = (deg, y, s) => `<g transform="rotate(${deg} 50 ${y})">${s}</g>`;
const both = s => s + `<g transform="matrix(-1 0 0 1 100 0)">${s}</g>`; // and its mirror image
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const star = (x, y, r, n = 4, q = 0.35) => "M" + Array.from({ length: 2 * n }, (_, i) => {
  const a = (i * 180 / n - 90) * Math.PI / 180, l = i % 2 ? r * q : r;
  return `${(x + l * Math.cos(a)).toFixed(1)} ${(y + l * Math.sin(a)).toFixed(1)}`;
}).join("L") + "Z";
const isRed = suit => suit === "h" || suit === "d";

// ---- Suits, drawn in a 100 × 100 box ----
const SUITS = {
  s: "M50 4C58 24 92 40 92 64C92 84 66 88 55 72C56 84 60 92 68 97H32C40 92 44 84 45 72C34 88 8 84 8 64C8 40 42 24 50 4Z",
  h: "M50 95C40 76 6 58 6 32C6 6 40 2 50 26C60 2 94 6 94 32C94 58 60 76 50 95Z",
  d: "M50 3C60 22 74 38 88 50C74 62 60 78 50 97C40 78 26 62 12 50C26 38 40 22 50 3Z",
  c: "M50 5C70 5 78 26 65 41C82 34 95 46 93 61C91 80 66 85 55 69C56 83 60 92 68 97H32C40 92 44 83 45 69C34 85 9 80 7 61C5 46 18 34 35 41C22 26 30 5 50 5Z",
};
const drawnSuit = (k, x, y, size, fill, halo) =>
  `<path d="${SUITS[k]}" transform="translate(${(x - size / 2).toFixed(1)} ${(y - size / 2).toFixed(1)}) scale(${size / 100})" fill="${fill}"${halo ? ` stroke="${halo}" stroke-width="7" paint-order="stroke"` : ""}/>`;

// ---- Classic and Gold deco: the same court in other colours ----
function court(rank, k, P) {
  const L = P.line, g = P.gold, [a, b] = isRed(k) ? [P.b, P.a] : [P.a, P.b];
  const body = path("M22 62V56Q25 48 40 46H60Q75 48 78 56V62Z", a, L) + path("M40 46L50 62L60 46Z", g, L) + path("M28 62V52M33 62V49M67 62V49M72 62V52", "none", g, 2);
  const eyes = dot(46.5, 35, 1, L) + dot(53.5, 35, 1, L);
  if (rank === "K") return body + path("M38 30H62V42Q58 54 50 55Q42 54 38 42Z", b, L) + path("M41 28H59V39Q56 46 50 46Q44 46 41 39Z", P.skin, L) + path("M43 40Q50 36 57 40Q55 50 50 51Q45 50 43 40Z", b)
    + path("M37 29L35 15L43 21L50 12L57 21L65 15L63 29Z", g, L) + path("M37 26H63", "none", a, 2) + path("M74 60V20L76 15L78 20V60Z", P.skin, L) + path("M70 48H82", "none", g, 3) + eyes;
  if (rank === "Q") return body + path("M37 27Q34 40 32 50Q42 54 50 50Q58 54 68 50Q66 40 63 27Z", b, L) + path("M41 28H59V37Q57 46 50 47Q43 46 41 37Z", P.skin, L)
    + path("M37 28Q38 18 42 17L46 22L50 14L54 22L58 17Q62 18 63 28Q50 23 37 28Z", g, L) + path("M47 42Q50 44 53 42", "none", P.lips, 1.6)
    + path("M28 56V38", "none", L, 1.2) + dot(28, 35, 5, a, L) + dot(28, 35, 1.8, g) + eyes;
  return body + path("M38 28V44Q42 50 45 44V28ZM62 28V44Q58 50 55 44V28Z", g, L) + path("M41 28H59V38Q56 46 50 47Q44 46 41 38Z", P.skin, L)
    + path("M35 29Q36 16 52 16Q64 17 65 29Z", b, L) + path("M35 29H65", "none", g, 3) + path("M60 20Q70 8 78 15Q70 17 63 25Z", a, L) + eyes;
}
const CLASSIC = { line: "#17181C", a: "#C4202F", b: "#1F3F86", gold: "#E8B53A", skin: "#FFFEFA", lips: "#C4202F" };
const DECO = { line: "#E6C577", a: "#2B2419", b: "#4A3A1D", gold: "#E6C577", skin: "#14110D", lips: "#F08A78" };
const classic = (r, k) => (r === "A" ? "" : court(r, k, CLASSIC));
const RAYS = times(24, i => {
  const x = Math.cos(i * Math.PI / 12), y = Math.sin(i * Math.PI / 12);
  return Math.abs(x) < 0.88 ? path(`M50 34L${(50 + 34 * x).toFixed(1)} ${(34 + (y < 0 ? 26 : 30) * y).toFixed(1)}`, "none", "#C9A254", 0.6) : "";
});
const deco = (r, k) => (r === "A" ? RAYS : court(r, k, DECO));

// ---- Woodblock: samurai, lady, ronin ----
function woodblock(r, k) {
  const L = "#1D2A44", R = "#C8402F", B = "#2F5480", l = "#8FB3C4", g = "#CF9F3F", s = "#FBEEDA", [x, y] = isRed(k) ? [R, B] : [B, R];
  if (r === "A") return dot(50, 33, 23, R) + both(times(3, i => dot(24 + i * 9, 62, 6.5, l, L, 0.8) + dot(24 + i * 9, 62, 3.4, s, L, 0.6)));
  if (r === "K") return path("M18 62L24 48L40 44H60L76 48L82 62Z", x, L) + both(path("M23 53L40 50M21 58L40 55", "none", g, 1.6) + path("M35 27L22 40L38 41Z", x, L)) + path("M39 28H61V42L50 51L39 42Z", s, L)
    + path("M39 38L50 42L61 38L59 47L50 53L41 47Z", y, L) + path("M45 46H55", "none", s, 1.5) + path("M34 31Q33 14 50 14Q67 14 66 31Q50 25 34 31Z", x, L)
    + path("M50 24Q36 21 31 6Q41 16 50 17Q59 16 69 6Q64 21 50 24Z", g, L) + path("M42 34L47 36M58 34L53 36", "none", L, 1.6);
  if (r === "Q") return path("M20 62Q26 47 43 46L50 56L57 46Q74 47 80 62Z", x, L) + both(path("M43 46L50 56L47 58L39 48Z", g, L, 0.7) + dot(30, 56, 2.6, s)) + path("M31 34Q25 13 50 13Q75 13 69 34Q67 42 60 43H40Q33 42 31 34Z", L)
    + dot(50, 11, 6.5, L) + both(path("M28 13L42 20", "none", g, 1.8) + dot(28, 13, 2.6, y, L, 0.6)) + path("M41 27Q50 20 59 27V37Q57 46 50 48Q43 46 41 37Z", s, L)
    + path("M44 34Q46 35.5 48 34.5M52 34.5Q54 35.5 56 34M44 30H47M53 30H56", "none", L) + path("M48 42Q50 40.5 52 42Q50 44 48 42Z", R);
  return path("M72 62L86 36L89 38L77 62Z", g, L) + path("M22 62Q26 48 43 47L50 58L57 47Q74 48 78 62Z", x, L) + path("M43 47L50 58L57 47L54 45H46Z", s, L) + path("M41 34H59V41Q56 49 50 50Q44 49 41 41Z", s, L)
    + path("M50 9L82 32Q50 41 18 32Z", g, L) + path("M50 9L30 34M50 9L40 36M50 9V37M50 9L60 36M50 9L70 34", "none", L, 0.8) + path("M46 45Q50 43 54 45M43 36L48 39M57 36L52 39", "none", L, 1.2);
}

// ---- Khon: giant, lady, Hanuman ----
function khon(r, k) {
  const L = "#0B2D30", g = "#F2C14E", R = "#D8423A", [x, y] = isRed(k) ? ["#C2386B", "#2E7FA8"] : ["#2E7FA8", "#C2386B"];
  if (r === "A") return times(12, i => turn(i * 30, 34, path("M50 34Q42 20 50 7Q58 20 50 34Z", i % 2 ? R : g, L, 0.8))) + dot(50, 34, 13.5, "#0F4A4A", g, 1.2);
  const body = path("M22 62Q26 51 42 49H58Q74 51 78 62Z", x, L) + path("M36 50Q50 62 64 50L60 47H40Z", g, L) + both(path("M32 52Q18 51 14 39Q24 46 36 48Z", g, L)) + path("M46 57L50 52L54 57L50 62Z", R, L, 0.7);
  const crown = path("M35 28L38 20H62L65 28Z", g, L) + path("M40 20L43 14H57L60 20Z", g, L) + path("M45 14L50 3L55 14Z", g, L) + path("M39 24H61", "none", R, 2) + dot(50, 24, 2.2, y, L, 0.6);
  const ears = both(path("M37 34Q26 30 27 15Q32 24 39 25Z", g, L));
  if (r === "K") return body + ears + path("M36 28H64V42Q60 53 50 53Q40 53 36 42Z", "#4FAE6D", L) + both(dot(43.5, 34, 3.8, "#fff", L) + dot(44, 34.4, 1.6, L) + path("M38 29Q43 27 48 31", "none", L, 1.8))
    + path("M42 45Q50 41 58 45Q50 52 42 45Z", R, L) + both(path("M42 46L43.5 40.5L45.5 46Z", "#fff", L, 0.6)) + path("M48 38Q50 41 52 38", "none", L) + crown;
  if (r === "Q") return body + ears + path("M37 27H63V40H37Z", "#1C1410") + path("M40 27H60V37Q58 47 50 49Q42 47 40 37Z", "#FBE3BE", L) + path("M43 35Q45.5 37 48 35M52 35Q54.5 37 57 35", "none", L, 1.2)
    + path("M43 31.5Q45.5 29.5 48 31.5M52 31.5Q54.5 29.5 57 31.5", "none", L, 0.9) + path("M47 42Q50 40.5 53 42Q50 45 47 42Z", R) + crown + dot(35, 27, 3.5, "#fff", L, 0.7) + dot(35, 27, 1.2, g);
  return body + both(dot(35, 36, 5, "#fff", L) + dot(35, 36, 2.4, "#F3B7A8")) + dot(50, 36, 15, "#fff", L) + oval(50, 43, 9.5, 7, "#FBE3BE", L) + path("M43 43Q50 47 57 43Q55 50 50 50Q45 50 43 43Z", R, L)
    + both(dot(44, 33, 3.4, g, L) + dot(44.3, 33.3, 1.6, L) + path("M39 29Q43 26 47 29", "none", R, 1.6) + dot(48.6, 39.5, 0.8, L)) + path("M35 27L37 18L43 22L50 10L57 22L63 18L65 27Q50 21 35 27Z", g, L) + dot(50, 20, 2.2, R, L, 0.6);
}

// ---- Bull and bear: bull, owl, bear ----
function animals(r, k) {
  const L = "#2B2320", g = "#F0B429", [x, y] = isRed(k) ? ["#C93B3B", "#29508F"] : ["#29508F", "#C93B3B"];
  if (r === "A") return both([-155, -130, -105, -80, -55].map(a => turn(a, 34, oval(50, 10, 3.2, 6.5, "#5E9C62", L, 0.7))).join(""));
  const crown = path("M42 19L40 9L46 13L50 7L54 13L60 9L58 19Z", g, L);
  const coat = path("M20 62Q24 51 40 49H60Q76 51 80 62Z", x, L) + path("M41 49L50 62L59 49Z", "#fff", L), tie = path("M47.5 52H52.5L51.5 55L53 62H47L48.5 55Z", y, L, 0.7);
  if (r === "K") return coat + tie + both(path("M38 28Q23 29 23 9Q29 20 42 19Z", "#F4E3C0", L) + path("M37 30Q28 30 27 36Q34 38 39 35Z", "#7A4A2B", L)) + path("M36 22Q50 15 64 22L61 44Q58 53 50 53Q42 53 39 44Z", "#8E5833", L)
    + oval(50, 46, 10.5, 7, "#EFB8A4", L) + both(dot(46, 45, 1.4, L) + dot(44, 33, 1.9, L) + path("M40 28L47 30", "none", L, 1.8)) + path("M46.5 49A3.5 3.5 0 1 0 53.5 49", "none", g, 1.8) + crown;
  if (r === "Q") return coat + path("M31 17L39 22H61L69 17V40Q66 54 50 54Q34 54 31 40Z", "#8C6BB1", L) + both(dot(41.5, 33, 8, "#fff", L) + dot(42.5, 33, 3.6, L) + dot(41.5, 31.6, 1.1, "#fff")) + path("M46.5 38H53.5L50 45Z", g, L)
    + path("M43 48L45 50L47 48L49 50L51 48L53 50L55 48L57 50", "none", "#fff", 1.2) + times(8, i => dot(36 + i * 4, +(54 + (3 - Math.abs(i - 3.5)) * 1.1).toFixed(2), 1.9, "#fff", L, 0.6)) + crown;
  return coat + tie + both(dot(36, 23, 5.5, "#5A4032", L) + dot(36, 23, 2.6, "#C99B77")) + dot(50, 36, 16.5, "#6E4E3C", L) + oval(50, 43, 9, 6.5, "#E2C09C", L) + oval(50, 40, 3, 2.1, L)
    + path("M50 42V45M46 46Q50 48 54 46", "none", L, 1.1) + both(dot(43.5, 33, 1.9, L)) + path("M38 21Q38 9 50 9Q62 9 62 21Z", x, L) + path("M31 23Q50 16 69 23Q50 27 31 23Z", x, L) + path("M38.5 18Q50 15 61.5 18", "none", g, 2);
}

// ---- Bauhaus: faces from squares, circles and triangles ----
function bauhaus(r, k) {
  const R = "#D8352A", B = "#1E4FA3", Y = "#F2B91D", K = "#161616", [x, y] = isRed(k) ? [R, B] : [B, R];
  if (r === "A") return path("M24 58V14A44 44 0 0 1 68 58Z", Y) + path("M76 10V32H54A22 22 0 0 1 76 10Z", k === "h" ? B : R) + path("M62 58H78V42Z", k === "d" || k === "h" ? K : B);
  if (r === "K") return path("M22 62A28 13 0 0 1 78 62Z", x) + path("M36 24H50V52H36Z", Y) + path("M50 24H64V52H50Z", y) + path("M36 24V9L45.3 24L50 9L54.7 24L64 9V24Z", K) + dot(43, 34, 3.2, K) + path("M54 31H60V37H54Z", "#fff") + path("M42 43H58V46H42Z", K);
  if (r === "Q") return path("M22 62L50 42L78 62Z", x) + path("M50 17A17 17 0 0 0 33 34V52H50Z", K) + path("M50 17A17 17 0 0 1 67 34V52H50Z", y) + path("M50 23A12 12 0 0 0 50 47Z", Y) + path("M50 23A12 12 0 0 1 50 47Z", "#fff")
    + times(3, i => dot(38 + i * 12, i === 1 ? 12 : 14, 3.6, Y)) + path("M42 34H48V36H42Z", K) + dot(55, 35, 2.2, K) + path("M47 40H53A3 3 0 0 1 47 40Z", R);
  return path("M22 62V50H50V62Z", x) + path("M50 62V50H78A12 12 0 0 1 66 62Z", Y) + path("M36 27H64V38A14 14 0 0 1 36 38Z", "#F3C9A5") + path("M50 27H64V38A14 14 0 0 1 50 52Z", y) + path("M32 27H68V8Z", K) + dot(68, 10, 4.4, R)
    + dot(43, 35, 2.6, K) + path("M54 33.5H60V36.5H54Z", "#fff") + path("M43 43H50V45.5H43Z", K);
}

// ---- Celestial: sun, moon, comet ----
function celestial(r) {
  const S = "#DDE5F8", g = "#F0CB74", N = "#141B3C";
  if (r === "A") return dot(50, 34, 24, "none", S, 0.7) + dot(50, 34, 18, "none", g, 0.7) + dot(33, 17, 3.2, g) + dot(74, 34, 2.2, S) + dot(59, 49.6, 2, g) + path("M26 34A24 24 0 0 0 50 58", "none", g, 1.6);
  const sky = path(star(28, 16, 4), S) + path(star(73, 46, 3.4), S) + dot(74, 17, 1, S) + dot(26, 42, 1, S) + dot(33, 52, 0.9, S);
  const cloud = both(path("M18 62Q18 55 25 55Q28 49 35 53Q42 49 45 56Q50 56 50 62Z", "#33406F", S, 0.9));
  const face = path("M43 33Q45.5 35.5 48 33M52 33Q54.5 35.5 57 33", "none", N, 1.2) + path("M50 34L48.6 39H51", "none", N, 0.9) + path("M46 42.5Q50 45.5 54 42.5", "none", N, 1.3);
  if (r === "K") return sky + times(16, i => turn(i * 22.5, 35, i % 2 ? path("M48 21Q46 16 50 13Q54 16 52 21Z", "#D98E4A") : path("M46.5 21L50 9L53.5 21Z", g))) + dot(50, 35, 14.5, g, N) + face + cloud;
  if (r === "Q") return sky + path("M60 9A25 25 0 1 0 64 54A21 21 0 0 1 54 41L49 38L53 33Q48 20 60 9Z", S) + path("M40 31Q43.5 34 47 31", "none", N, 1.4) + path("M46 43.5Q49.5 45 51.5 42.5", "none", N, 1.3) + dot(39, 40, 2.6, "#E9A9B4")
    + path("M68 9V22", "none", g, 0.8) + path(star(68, 27, 6, 5, 0.45), g) + cloud;
  return sky + path("M42 30L25 7L48 22ZM38 36L22 25L42 28Z", "#33406F") + path("M42 28L28 10M38 34L25 26", "none", S, 0.9) + path(star(52, 35, 24, 8, 0.6), S, N) + dot(52, 35, 12, g, N, 0.8) + `<g transform="translate(2 1)">${face}</g>` + cloud;
}

// ---- Pixel: rows of squares; a letter is a colour, "." is empty ----
const PIXELS = {
  K: ["..g..g..g..g..", "..gg.gggg.gg..", "..gggrggrggg..", "..gggggggggg..", "..hssssssssh..", "..hskssssksh..", "..hssssssssh..", "..hhhhsshhhh..", "..hhhhhhhhhh..", "...hhhhhhhh...", ".aaggghhgggaa.", "aaaaaggggaaaaa", "agaaaaggaaaaga"],
  Q: ["....g.gg.g....", "...gggggggg...", "..hhhhhhhhhh..", ".hhhsssssshhh.", ".hhsskssksshh.", ".hhsssssssshh.", ".hhpssssssphh.", ".hhsssrrssshh.", ".hhhsssssshhh.", ".hh..ssss..hh.", "..aaggggggaa..", ".aaaaggggaaaa.", "aagaaaggaaagaa"],
  J: ["..........rr..", "...bbbbbbrr...", "..bbbbbbbbbb..", ".bbbbbbbbbbbb.", ".gggggggggggg.", "..hssssssssh..", "..hskssssksh..", "..hssssssssh..", "..hsssrrsssh..", "...ssssssss...", ".....ssss.....", "..aaaggggaaa..", ".aagaaggaagaa."],
  [JOKER]: [".g..........g.", ".aa...gg...bb.", ".aaa..ab..bbb.", "..aaa.ab.bbb..", "..aaaaabbbbb..", "..gggggggggg..", "...ssssssss...", "...skssssks...", "...ssssssss...", "...srssssrs...", "....srrrrs....", "..babbaabaab..", ".bbgaabbaagaa."],
};
const PIXEL_SUITS = {
  h: [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."], s: ["...#...", "..###..", ".#####.", "#######", "#######", "...#...", "..###.."],
  d: ["...#...", "..###..", ".#####.", "#######", ".#####.", "..###..", "...#..."], c: ["..###..", "..###..", "#######", "##.#.##", "...#...", "..###.."],
};
function pixels(rows, x, y, c, colors) {
  const out = {}, n = v => +v.toFixed(2);
  rows.forEach((row, j) => {
    for (const m of row.matchAll(/([^.])\1*/g)) (out[m[1]] ??= []).push(`M${n(x + m.index * c)} ${n(y + j * c)}h${n(m[0].length * c)}v${n(c)}h${n(-m[0].length * c)}z`);
  });
  return Object.entries(out).map(([k, d]) => `<path shape-rendering="crispEdges" d="${d.join("")}" fill="${colors[k]}"/>`).join("");
}
const pixelSuit = (k, x, y, size, fill) => pixels(PIXEL_SUITS[k], x - size / 2, y - PIXEL_SUITS[k].length * size / 14, size / 7, { "#": fill });
function pixel(r, k) {
  if (r === "A") return [[27, 42], [70, 16], [67, 46]].map(([x, y]) => `<path shape-rendering="crispEdges" d="M${x} ${y}h3v3h-3zM${x - 3} ${y + 3}h9v3h-9zM${x} ${y + 6}h3v3h-3z" fill="#FFC53D"/>`).join("");
  const red = isRed(k);
  return pixels(PIXELS[r], 22, 8.5, 4, { g: "#FFC53D", s: "#FFD9B0", h: red ? "#B4472E" : "#5A3422", r: "#E0344F", b: red ? "#3358C4" : "#7A3FB0", k: "#1B1230", p: "#FF9E9E", a: red ? "#D6314F" : "#3358C4" });
}

/** The joker, for holdings past the two of their suit: the same jester in the colours of each style [one side, other side, face, line, bells]. */
const jester = ([a, b, skin, L, g]) => path("M24 62Q28 50 42 49H50V62Z", a, L) + path("M76 62Q72 50 58 49H50V62Z", b, L) + path("M36 49L42 58L46 50L50 60L54 50L58 58L64 49Q50 44 36 49Z", g, L)
  + path("M39 29H61V38Q58 49 50 50Q42 49 39 38Z", skin, L) + path("M50 29H37Q24 30 22 17Q30 22 36 19Q42 13 50 10Z", a, L) + path("M50 29H63Q76 30 78 17Q70 22 64 19Q58 13 50 10Z", b, L) + path("M37 29H63", "none", g, 3)
  + dot(22, 17, 3, g, L) + dot(78, 17, 3, g, L) + dot(50, 9, 3, g, L) + dot(45, 36, 1.5, L) + dot(55, 36, 1.5, L) + path("M43 41Q50 48 57 41", "none", L, 1.5);

// ---- The styles ----
const SANS = "var(--font)";
const PLACES = { 1: [[50, 33]], 2: [[35, 33], [65, 33]], 3: [[35, 21], [65, 21], [50, 43]], 4: [[35, 21], [65, 21], [35, 44], [65, 44]], 5: [[35, 20], [65, 20], [50, 33], [35, 46], [65, 46]] };

/**
 * ink: the colour of each suit; band: behind the name; frame: a second line inside the edge; halo: around the large suit of an ace;
 * wide: how wide a letter of the name is next to its height, so names fit.
 */
export const CARD_STYLES = [
  { id: "deco", name: "Gold deco", draw: deco, joker: ["#4A3A1D", "#2B2419", "#14110D", "#E6C577", "#E6C577"], paper: "#14110D", edge: "#C9A254", frame: "#C9A254", halo: "#14110D", ink: { s: "#E6C577", h: "#F08A78", d: "#8CC8EE", c: "#F6EBD0" },
    band: "#14110D", nameInk: "#E6C577", gain: "#9ED18B", loss: "#F2917F", rankFont: `"Poiret One", ${SANS}`, font: `"Josefin Sans", ${SANS}`, wide: 0.68 },
  { id: "classic", name: "Classic", draw: classic, joker: ["#C4202F", "#1F3F86", "#FFFEFA", "#17181C", "#E8B53A"], paper: "#FFFEFA", edge: "#CFC8B8", ink: { s: "#17181C", h: "#C4202F", d: "#C4202F", c: "#17181C" },
    band: "#FFFEFA", bandEdge: "#17181C", nameInk: "#17181C", gain: "#14703A", loss: "#B3231A", rankFont: `"Playfair Display", serif`, font: SANS, wide: 0.7 },
  { id: "woodblock", name: "Woodblock", draw: woodblock, joker: ["#C8402F", "#2F5480", "#FBEEDA", "#1D2A44", "#CF9F3F"], paper: "#F3E3C0", edge: "#1D2A44", frame: "#C8402F", halo: "#F3E3C0", ink: { s: "#1D2A44", h: "#A82E20", d: "#1F5C86", c: "#3F5A2A" },
    band: "#1D2A44", nameInk: "#FBEEDA", gain: "#A8DFA0", loss: "#FFB0A2", rankFont: `"Shippori Mincho", serif`, font: `"Shippori Mincho", serif`, wide: 0.72 },
  { id: "khon", name: "Khon", draw: khon, joker: ["#C2386B", "#2E7FA8", "#FBE3BE", "#0B2D30", "#F2C14E"], paper: "#0F4A4A", edge: "#F2C14E", frame: "#F2C14E", aceSize: 18, ink: { s: "#FBE3BE", h: "#FF9C8A", d: "#8FD3F2", c: "#F2C14E" },
    band: "#0A3335", nameInk: "#F2C14E", gain: "#A5EBA9", loss: "#FFB0A2", rankFont: `"Chonburi", serif`, font: `"Chonburi", serif`, wide: 0.76 },
  { id: "animals", name: "Bull and bear", draw: animals, joker: ["#C93B3B", "#29508F", "#F4E3C0", "#2B2320", "#F0B429"], paper: "#E6F0F5", edge: "#2B2320", round: 10, ink: { s: "#29508F", h: "#C93B3B", d: "#B4600E", c: "#2F6E45" },
    band: "#2B2320", nameInk: "#FFF6E0", gain: "#9BE8A8", loss: "#FFADA0", rankFont: `"Fredoka", ${SANS}`, font: `"Fredoka", ${SANS}`, wide: 0.68 },
  { id: "bauhaus", name: "Bauhaus", draw: bauhaus, joker: ["#D8352A", "#1E4FA3", "#F4F1E8", "#161616", "#F2B91D"], paper: "#F4F1E8", edge: "#161616", halo: "#F4F1E8", round: 2, ink: { s: "#161616", h: "#D8352A", d: "#1E4FA3", c: "#5B5B55" },
    band: "#161616", nameInk: "#F4F1E8", gain: "#8FE3A0", loss: "#FF9F92", rankFont: `"Jost", ${SANS}`, font: `"Jost", ${SANS}`, wide: 0.7 },
  { id: "celestial", name: "Celestial", draw: celestial, joker: ["#33406F", "#5A4A86", "#F0CB74", "#141B3C", "#DDE5F8"], paper: "#141B3C", edge: "#DDE5F8", frame: "#6473AD", aceSize: 26, ink: { s: "#DDE5F8", h: "#FFA7B0", d: "#8CC8EE", c: "#F0CB74" },
    band: "#141B3C", nameInk: "#F0CB74", gain: "#A5EBA9", loss: "#FFADA0", rankFont: `"Cinzel", serif`, font: `"Cinzel", serif`, wide: 0.8 },
  { id: "pixel", name: "Pixel", draw: pixel, suit: pixelSuit, paper: "#FFF3DC", edge: "#2A1A3E", round: 3, ink: { s: "#3A2F6B", h: "#D6314F", d: "#C2620A", c: "#1F7A5C" },
    band: "#2A1A3E", nameInk: "#FFF3DC", gain: "#7CF29A", loss: "#FF9FAE", rankFont: `"Jersey 10", monospace`, font: `"Jersey 10", monospace`, wide: 0.46, scale: 1.15 },
];
export const cardStyle = id => CARD_STYLES.find(s => s.id === id) || CARD_STYLES[0];
/** The fonts of the styles; the browser only fetches the files of those on screen. */
export const CARD_FONTS = "https://fonts.googleapis.com/css2?family=Poiret+One&family=Josefin+Sans:wght@700&family=Playfair+Display:wght@700&family=Shippori+Mincho:wght@700&family=Chonburi&family=Fredoka:wght@700&family=Jost:wght@700&family=Cinzel:wght@700&family=Jersey+10&display=swap";

/** Everything on a card but the rank and the words, as SVG. */
export function cardArt(style, suit, rank) {
  const P = style, ink = P.ink[suit], pip = P.suit || drawnSuit, n = +rank;
  const spots = c => (PLACES[c] || []).map(([x, y]) => pip(suit, x, y, c < 3 ? 17 : 13, ink)).join("");
  let top, bottom;
  if (n) { top = spots(Math.ceil(n / 2)); bottom = spots(Math.floor(n / 2)); }
  else {
    top = rank === JOKER && P.joker ? jester(P.joker) : P.draw(rank, suit);
    if (rank === "A") top += pip(suit, 50, 34, P.aceSize || 38, ink, P.halo);
    bottom = top;
  }
  const corner = pip(suit, 13, 32, 11, ink);
  return top + corner + `<g transform="rotate(180 50 70)">${bottom}${corner}</g>`;
}
