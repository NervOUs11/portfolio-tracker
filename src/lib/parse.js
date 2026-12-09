import { normAssetType, normCryptoTx } from "./assets.js";

// ---------- CSV parsing (handles quoted fields with commas) ----------
export function parseCSV(text) {
  const rows = []; let row = [], field = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ""; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// ---------- Date parsing: Thai + English months, numeric ----------
const THAI_MONTHS = { "มกราคม":1,"กุมภาพันธ์":2,"มีนาคม":3,"เมษายน":4,"พฤษภาคม":5,"มิถุนายน":6,
  "กรกฎาคม":7,"สิงหาคม":8,"กันยายน":9,"ตุลาคม":10,"พฤศจิกายน":11,"ธันวาคม":12 };
const EN_MONTHS = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12 };

export function parseDate(s) {
  s = (s || "").trim();
  if (!s) return null;
  const parts = s.split(/[\/\-\.]/).map(p => p.trim());
  if (parts.length === 3) {
    let [a, b, c] = parts;
    let month = THAI_MONTHS[b] || EN_MONTHS[b.slice(0, 3).toLowerCase()] || null;
    let day, year;
    if (month) { day = +a; year = +c; }
    else if (a.length === 4) { year = +a; month = +b; day = +c; }   // YYYY-MM-DD
    else { day = +a; month = +b; year = +c; }                        // DD/MM/YYYY
    if (year > 2400) year -= 543;  // Buddhist era → CE
    if (year && month >= 1 && month <= 12 && day >= 1 && day <= 31)
      return new Date(Date.UTC(year, month - 1, day));
  }
  const d = new Date(s);
  return isNaN(d) ? null : d;
}

export function parseNum(s) {
  if (s == null) return null;
  s = String(s).replace(/[",\s%$]/g, "");
  if (s === "" || s === "-") return null;
  const n = Number(s);
  return isNaN(n) ? null : n;
}

// Split ratio "4:1", "4/1", "4 for 1", "1:10" → [splitTo, splitFrom]; null if it isn't one
export function parseRatio(s) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(?::|\/|for|to)\s*(\d+(?:\.\d+)?)\s*$/i.exec(String(s || ""));
  if (!m) return null;
  const to = +m[1], from = +m[2];
  return to > 0 && from > 0 ? [to, from] : null;
}

// ---------- Column detection ----------
// Maps flexible header names → canonical keys. Works for the Thai sheet and generic CSVs.
const HEADER_MAP = [
  { key: "date",    match: h => /วันที่|^date/i.test(h) },
  { key: "ticker",  match: h => /ชื่อหุ้น|ชื่อ|ticker|symbol|stock/i.test(h) },
  { key: "assetType", match: h => /^asset|asset.?type|ประเภทสินทรัพย์|สินทรัพย์/i.test(h) },
  { key: "currency",  match: h => /^currency$|^ccy$|สกุลเงิน/i.test(h) },
  { key: "fx",        match: h => /^fx|exchange rate|อัตราแลกเปลี่ยน/i.test(h) },
  { key: "action",  match: h => /action|side|type|ประเภท/i.test(h) },
  { key: "price",   match: h => /ราคา|ราคาตอนที่|^price|ราคาซื้อ|NAVตอนที่/i.test(h) },
  { key: "shares",  match: h => /จำนวนหุ้น|shares|quantity|qty|units|จำนวนหน่วย/i.test(h) },
  { key: "amount",  match: h => /ราคาที่จ่าย|^amount|total paid/i.test(h) },
  { key: "fee",     match: h => /ค่าธรรมเนียม|fee|commission/i.test(h) },
  // ต้นทุน (บาท) / ต้นทุน (USD) / ต้นทุน — any spacing, incl. no space or a non-breaking space from Sheets
  { key: "cost",    match: h => /^ต้นทุน\s*\(\s*(บาท|THB|USD)\s*\)|^ต้นทุน\s*\(|^ต้นทุน$|^cost|^invested/i.test(h) },
  { key: "curValue",match: h => /มูลค่าปัจจุบัน|current value|market value/i.test(h) },
  { key: "pl",      match: h => /กำไร\/ขาดทุน \(USD|^p[\/&]?l$|profit/i.test(h) },
  { key: "note",    match: h => /note|หมายเหตุ|memo/i.test(h) },
  // Split rows: "4:1" (the app's own CSV export writes this column)
  { key: "splitRatio", match: h => /split.?ratio|^ratio$|อัตราส่วน/i.test(h) },
];

export function detectColumns(rows) {
  // Find the header row: the first row that mentions an action/date-like column.
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const cols = {};
    // Only scan up to the first big gap (the sheet has a summary block pasted to the right).
    let limit = rows[r].length;
    for (let c = 0; c < rows[r].length; c++) {
      const h = (rows[r][c] || "").trim();
      if (h === "" && c > 2 && rows[r].slice(c, c + 2).every(x => !x || !x.trim())) { limit = c; break; }
    }
    for (let c = 0; c < limit; c++) {
      const h = (rows[r][c] || "").trim();
      if (!h) continue;
      for (const m of HEADER_MAP)
        if (cols[m.key] === undefined && m.match(h)) { cols[m.key] = c; break; }
    }
    if (cols.date !== undefined && cols.ticker !== undefined && cols.action !== undefined)
      return { headerRow: r, cols };
  }
  return null;
}

// ---------- Build transactions ----------
// Stable per-transaction id (for edit / delete)
let TX_SEQ = 0;
export const nextTxId = () => "t" + Date.now().toString(36) + "_" + (TX_SEQ++);

// Money columns are in the row's Currency column if present; otherwise THB / USD when any money
// header says so — price, total paid, invested or fee, e.g. "ต้นทุน (บาท)" or "ราคาที่จ่าย (USD)" —
// else USD with ccyDefaulted set (corrected to THB if the ticker turns out to be on SET).
// Asset type comes from an "Asset type" column, else null (stock vs ETF inferred from the live quote).
export function buildTransactions(rows, det) {
  const { headerRow, cols } = det;
  const hdr = k => (cols[k] !== undefined ? rows[headerRow][cols[k]] || "" : "");
  const moneyHdrs = ["price", "amount", "cost", "fee"].map(hdr).join(" ");
  const hdrCcy = /THB|บาท/i.test(moneyHdrs) ? "THB" : /USD|\$/i.test(moneyHdrs) ? "USD" : null;
  const txs = [];
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    const get = k => cols[k] !== undefined ? (row[cols[k]] || "").trim() : "";
    const date = parseDate(get("date"));
    const ticker = get("ticker").toUpperCase();
    const actionRaw = get("action");
    if (!date || !ticker || !actionRaw) continue;
    const action = actionRaw.charAt(0).toUpperCase() + actionRaw.slice(1).toLowerCase();
    const ccyRaw = get("currency").toUpperCase();
    const rowCcy = /THB|บาท/.test(ccyRaw) ? "THB" : /USD|\$/.test(ccyRaw) ? "USD" : hdrCcy;
    // A Split row with a ratio carries only the ratio (units × splitTo/splitFrom, no money)
    const ratio = action === "Split" ? parseRatio(get("splitRatio")) : null;
    if (ratio) {
      txs.push(normCryptoTx({
        id: nextTxId(), date, ticker, action, assetType: normAssetType(get("assetType")),
        currency: rowCcy || "USD", ccyDefaulted: !rowCcy, fx: null,
        splitTo: ratio[0], splitFrom: ratio[1], ratioFrom: "file",
        price: null, shares: null, amount: null, fee: null, cost: null, note: get("note"),
      }));
      continue;
    }
    txs.push(normCryptoTx({ // THB_BTC → BTC, crypto, paid in THB
      id: nextTxId(),
      date, ticker, action,
      assetType: normAssetType(get("assetType")),
      currency: rowCcy || "USD",
      ccyDefaulted: !rowCcy, // nothing in the CSV said which currency — may be corrected for SET stocks
      fx: parseNum(get("fx")),
      price: parseNum(get("price")),
      shares: parseNum(get("shares")),
      amount: parseNum(get("amount")),
      fee: parseNum(get("fee")),
      cost: parseNum(get("cost")),
      curValue: parseNum(get("curValue")),
      pl: parseNum(get("pl")),
      note: get("note"),
    }));
  }
  txs.sort((a, b) => a.date - b.date);
  return txs;
}
