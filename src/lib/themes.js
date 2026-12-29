// The app's colour themes. Surfaces, accents and chart lines are in styles.css ([data-theme=…]); here:
// - scheme: "light" for a light page (CSS: [data-scheme=light])
// - pfColor / tabColor: the sidebar highlight colours that go with it
// - colors: its text colours, one per TEXT_COLORS entry in appearance.js

/** Buy / sell, ETF and crypto share the gain, loss and split colours unless given. */
const textSet = c => ({ buy: c.gain, sell: c.loss, etf: c.gain, crypto: c.split, ...c });

export const THEMES = [
  { id: "default", name: "Default", note: "Black and blue", pfColor: "#30D158", tabColor: "#FF5A36",
    colors: textSet({ text: "#FFFFFF", link: "#0A84FF", gain: "#30D158", loss: "#FF453A", split: "#FF9F0A", tag: "#64B0FF", stock: "#0A84FF", fund: "#BF5AF2" }) },
  { id: "crimson", name: "Crimson", note: "Dark red and cream", pfColor: "#F2D7B6", tabColor: "#E8263C",
    colors: textSet({ text: "#FBECEE", link: "#F2D7B6", gain: "#A8D672", loss: "#FF6B78", split: "#F5B15A", tag: "#F2D7B6", stock: "#9DB7E8", fund: "#D9A0E0" }) },
  { id: "copper", name: "Copper", note: "Brown, copper and teal", pfColor: "#6FB7A7", tabColor: "#D07A45",
    colors: textSet({ text: "#F5EDE4", link: "#6FB7A7", gain: "#9CCB6B", loss: "#FF7365", split: "#F0B95E", tag: "#E3AE8D", stock: "#8FB4E3", fund: "#C9A0DC" }) },
  { id: "indigo", name: "Indigo", note: "Navy, blue and orange", pfColor: "#FF8A5C", tabColor: "#3D6BFF",
    colors: textSet({ text: "#E9EDFF", link: "#FF8A5C", gain: "#4ADE9A", loss: "#FF6B81", split: "#FFC061", tag: "#9DB2FF", stock: "#7F9CFF", fund: "#C79BFF" }) },
  { id: "lagoon", name: "Lagoon", note: "Deep teal and yellow", pfColor: "#F4C95D", tabColor: "#17B8A6",
    colors: textSet({ text: "#E4F6F4", link: "#F4C95D", gain: "#6FDC8C", loss: "#FF7B72", split: "#F4C95D", crypto: "#FFAA66", tag: "#7AD9CC", stock: "#7FB8FF", fund: "#C9A4F5" }) },
  { id: "nebula", name: "Nebula", note: "Violet and mint", pfColor: "#3EE6C1", tabColor: "#8B5CF6",
    colors: textSet({ text: "#EFEAFF", link: "#B79CFF", gain: "#3EE6C1", loss: "#FF6F91", split: "#FFC46B", tag: "#B79CFF", stock: "#82AAFF", fund: "#E29BFF" }) },
  { id: "velvet", name: "Velvet", note: "Plum and pink", pfColor: "#E7B7D4", tabColor: "#C8407A",
    colors: textSet({ text: "#F6EAF1", link: "#E7B7D4", gain: "#8FDBA0", loss: "#FF6B6B", split: "#F2C078", tag: "#E7B7D4", stock: "#9DB5F5", fund: "#D3A0F0" }) },
  { id: "lilac", name: "Lilac", note: "Pale lilac, purple and lime", scheme: "light", pfColor: "#8FB02E", tabColor: "#7A4FC4",
    colors: textSet({ text: "#1F1730", link: "#7A4FC4", gain: "#476B10", loss: "#B32540", split: "#8A5808", tag: "#6D43B5", stock: "#2C5CBD", fund: "#9A35B0" }) },
  { id: "matcha", name: "Matcha", note: "Pale green, matcha and orange", scheme: "light", pfColor: "#D98E3B", tabColor: "#4F7A2E",
    colors: textSet({ text: "#1B2414", link: "#8F5412", gain: "#2A7230", loss: "#B22929", split: "#875108", tag: "#46702A", stock: "#2C5FAF", fund: "#8A3FA8" }) },
  { id: "sand", name: "Sand", note: "Cream, clay and teal", scheme: "light", pfColor: "#2F5D62", tabColor: "#B5652D",
    colors: textSet({ text: "#241B12", link: "#2F5D62", gain: "#33703A", loss: "#AF2A25", split: "#805400", crypto: "#994A18", tag: "#2F5D62", stock: "#2D5FA0", fund: "#87449B" }) },
  { id: "sorbet", name: "Sorbet", note: "Peach, raspberry and violet", scheme: "light", pfColor: "#7C5CFF", tabColor: "#E23E68",
    colors: textSet({ text: "#2B1420", link: "#6A48F0", gain: "#196E48", loss: "#B92222", split: "#8F5000", tag: "#6240E4", stock: "#2B5CC0", fund: "#A32FA0" }) },
];
export const themeById = id => THEMES.find(t => t.id === id) || THEMES[0];

/** Extras that go on top of any theme, one at a time. jihanki: the vending machine on the Holdings page; poker: the card table there. */
export const SPECIALS = [
  { id: "none" },
  { id: "jihanki", name: "Jihanki 自販株", note: "Your holdings in a Japanese vending machine, with your cash in the change tray" },
  { id: "poker", name: "Poker", note: "Your holdings as cards on a poker table, in eight card styles, with your cash as chips" },
];
