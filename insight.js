// Company data for the Insight mode, from Yahoo Finance. Three sources, each allowed to fail on its own:
//   timeseries    financial statements (no login needed)
//   quoteSummary  profile, analysts, earnings, ETF holdings (needs a cookie + "crumb"; sometimes rate-limited)
//   search        name, sector and news
// normalizeInsight() turns them into one plain object; whatever Yahoo doesn't have is null.

const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" };
const TIMEOUT = 15000;
const get = (url, headers = {}) => fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(TIMEOUT) });
const getJSON = async url => {
  const r = await get(url);
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
};

// ---- Sources ----
// Yahoo answers with an empty TotalRevenue for most companies; OperatingRevenue is then the revenue line
const STATEMENT = {
  revenue: ["TotalRevenue", "OperatingRevenue"], grossProfit: ["GrossProfit"], operatingIncome: ["OperatingIncome"],
  netIncome: ["NetIncome"], freeCashFlow: ["FreeCashFlow"], debt: ["TotalDebt"], equity: ["StockholdersEquity"],
};
// For the free cash flow DCF: each figure on its own, since companies report them for different years
const CAPITAL = { interest: "InterestExpense", tax: "TaxRateForCalcs", debt: "TotalDebt", minority: "MinorityInterest",
  cash: "CashCashEquivalentsAndShortTermInvestments", cashOnly: "CashAndCashEquivalents" };
const EV_EBITDA = "trailingEnterprisesValueEBITDARatio";
const SERIES_TYPES = [...new Set([...Object.values(STATEMENT).flat(), ...Object.values(CAPITAL), "PeRatio"])].flatMap(t => ["annual" + t, "quarterly" + t]).concat(EV_EBITDA);
const SERIES_VERSION = 3; // raise when SERIES_TYPES changes: older saved answers lack the new figures

async function fetchSeries(symbol) {
  const now = Math.floor(Date.now() / 1000), s = encodeURIComponent(symbol);
  const data = await getJSON(`https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${s}`
    + `?symbol=${s}&type=${SERIES_TYPES.join(",")}&period1=1420070400&period2=${now}`);
  return data?.timeseries?.result || [];
}

const MODULES = ["price", "summaryDetail", "defaultKeyStatistics", "financialData", "assetProfile", "calendarEvents",
  "recommendationTrend", "earningsHistory", "fundProfile", "topHoldings"].join(",");
let session = null; // { cookie, crumb }

async function openSession() {
  const r = await get("https://fc.yahoo.com"); // answers 404, but sets the cookie
  const cookie = r.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
  const c = await get("https://query2.finance.yahoo.com/v1/test/getcrumb", { cookie });
  const crumb = c.ok ? (await c.text()).trim() : "";
  if (!crumb || crumb.length > 40 || crumb.includes("<")) throw new Error("no crumb (HTTP " + c.status + ")");
  return { cookie, crumb };
}

/** The summary object, or null when Yahoo doesn't know the symbol. */
async function fetchSummary(symbol) {
  for (let attempt = 0; ; attempt++) {
    session ||= await openSession();
    const r = await get(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}`
      + `?modules=${MODULES}&crumb=${encodeURIComponent(session.crumb)}`, { cookie: session.cookie });
    if (r.ok) return (await r.json())?.quoteSummary?.result?.[0] || null;
    if (r.status === 404) return null;
    session = null; // an expired crumb answers 401: get a new one and try once more
    if (r.status !== 401 || attempt) throw new Error("HTTP " + r.status);
  }
}

const fetchSearch = symbol => getJSON("https://query1.finance.yahoo.com/v1/finance/search"
  + `?q=${encodeURIComponent(symbol)}&quotesCount=5&newsCount=12&listsCount=0`);

// ---- Normalizing ----
const raw = v => { const n = v && typeof v === "object" ? v.raw : v; return typeof n === "number" && isFinite(n) ? n : null; };
const text = v => (typeof v === "string" && v.trim() ? v.trim() : null);
const day = sec => (raw(sec) ? new Date(raw(sec) * 1000).toISOString().slice(0, 10) : null);
const first = (...vs) => vs.find(v => v != null) ?? null;
const webUrl = u => (/^https?:\/\//i.test(u || "") ? u : null); // links from Yahoo end up in an href

/** Rows by date, oldest first: [{ date, revenue, netIncome, … }]; missing figures are null. */
function statement(series, period) {
  const rows = {};
  for (const [key, names] of Object.entries(STATEMENT)) {
    for (const x of names.map(n => series[period + n]).find(l => l?.length) || []) {
      if (!x?.asOfDate) continue;
      (rows[x.asOfDate] ||= { date: x.asOfDate })[key] = raw(x.reportedValue);
    }
  }
  return Object.values(rows)
    .map(r => ({ date: r.date, ...Object.fromEntries(Object.keys(STATEMENT).map(k => [k, r[k] ?? null])) }))
    .filter(r => r.revenue != null || r.netIncome != null)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** What a DCF of the whole company needs, in the statements' currency. Balances are the newest known, flows a full year's. */
function capital(series, annual) {
  const list = (period, key) => (series[period + CAPITAL[key]] || []).filter(x => x.asOfDate && raw(x.reportedValue) != null)
    .map(x => ({ date: x.asOfDate, value: raw(x.reportedValue) })).sort((a, b) => (a.date < b.date ? -1 : 1));
  const newest = key => [list("annual", key).at(-1), list("quarterly", key).at(-1)].filter(Boolean).sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null;
  const interest = list("annual", "interest").at(-1) || null;
  return {
    flows: annual.filter(r => r.freeCashFlow != null).map(r => ({ date: r.date, value: r.freeCashFlow })),
    interest, interestDebt: interest && (list("annual", "debt").find(x => x.date === interest.date)?.value ?? null), // the debt it was paid on
    tax: list("annual", "tax").at(-1) || null,
    debt: newest("debt"), cash: newest("cash") || newest("cashOnly"), minority: newest("minority"),
  };
}

/** P/E at the end of each fiscal year and the last quarters, oldest first: [{ date, pe }]. None from a loss. */
const peHistory = series => Object.entries(Object.fromEntries(["annualPeRatio", "quarterlyPeRatio"].flatMap(t => series[t] || [])
  .filter(x => x.asOfDate && raw(x.reportedValue) > 0).map(x => [x.asOfDate, raw(x.reportedValue)])))
  .sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, pe]) => ({ date, pe }));

const SECTORS = { realestate: "Real estate", consumer_cyclical: "Consumer cyclical", basic_materials: "Basic materials",
  consumer_defensive: "Consumer defensive", technology: "Technology", communication_services: "Communication",
  financial_services: "Financials", utilities: "Utilities", industrials: "Industrials", energy: "Energy", healthcare: "Healthcare" };

/** seriesResult / summary / search: the three answers, null for one that failed. → null when the symbol is unknown. */
export function normalizeInsight(symbol, { series: seriesResult, summary, search }) {
  const series = {};
  for (const r of seriesResult || []) {
    const type = r?.meta?.type?.[0];
    if (type && Array.isArray(r[type])) series[type] = r[type].filter(Boolean);
  }
  const s = summary || {};
  const { price = {}, summaryDetail: sd = {}, defaultKeyStatistics: ks = {}, financialData: fd = {}, assetProfile: ap = {},
    calendarEvents: ce = {}, fundProfile: fp = {}, topHoldings: th = {} } = s;
  const hit = (search?.quotes || []).find(q => q.symbol === symbol) || null;
  const annual = statement(series, "annual"), quarterly = statement(series, "quarterly");
  if (!summary && !hit && !annual.length && !quarterly.length) return null;

  const quoteType = text(price.quoteType) || hit?.quoteType || "EQUITY";
  const isFund = quoteType === "ETF" || quoteType === "MUTUALFUND";
  const trend = (s.recommendationTrend?.trend || []).find(t => t.period === "0m");
  const votes = trend ? ["strongBuy", "buy", "hold", "sell", "strongSell"].map(k => [k, raw(trend[k]) || 0]) : [];
  const fees = fp.feesExpensesInvestment || {};
  const de = raw(fd.debtToEquity);
  const currency = first(text(sd.currency), text(price.currency));
  // Statements can be in another currency than the price (TSM: TWD and USD). Yahoo then divides one by the other as if
  // they were the same, so its price-to-book, price-to-sales and EV/EBITDA are wrong and left out.
  const financialCurrency = first(text(fd.financialCurrency), Object.values(series).flat().find(x => x.currencyCode)?.currencyCode);
  const mixed = !!currency && !!financialCurrency && currency.toUpperCase() !== financialCurrency.toUpperCase();
  const sameCcy = v => (mixed ? null : raw(v));

  // Price ÷ P/E: earnings per share in the price's own unit, also when the statements are in another currency (TSM)
  const epsOf = pe => (raw(price.regularMarketPrice) > 0 && raw(pe) ? Math.round((raw(price.regularMarketPrice) / raw(pe)) * 1e4) / 1e4 : null);

  const data = {
    symbol, quoteType,
    name: first(text(price.longName), text(hit?.longname), text(price.shortName), text(hit?.shortname), symbol),
    exchange: first(text(price.exchangeName), text(hit?.exchDisp)),
    currency, financialCurrency,
    profile: {
      sector: first(text(ap.sector), text(hit?.sector)), industry: first(text(ap.industry), text(hit?.industry)),
      country: text(ap.country), website: webUrl(ap.website), employees: raw(ap.fullTimeEmployees), summary: text(ap.longBusinessSummary),
    },
    valuation: {
      marketCap: raw(sd.marketCap), eps: epsOf(sd.trailingPE), forwardEps: epsOf(sd.forwardPE), pe: raw(sd.trailingPE), forwardPe: raw(sd.forwardPE), peg: raw(ks.pegRatio),
      pb: sameCcy(ks.priceToBook), ps: sameCcy(sd.priceToSalesTrailing12Months),
      evEbitda: first(sameCcy(ks.enterpriseToEbitda), raw(series[EV_EBITDA]?.at(-1)?.reportedValue)),
    },
    // Shares of revenue / equity / assets and growth rates are fractions: 0.25 = 25%
    margins: isFund ? {} : { gross: raw(fd.grossMargins), operating: raw(fd.operatingMargins), net: raw(fd.profitMargins),
      roe: raw(fd.returnOnEquity), roa: raw(fd.returnOnAssets) },
    growth: { revenue: raw(fd.revenueGrowth), eps: raw(fd.earningsGrowth) }, // latest quarter against a year earlier
    health: { debtToEquity: de == null ? null : de / 100, currentRatio: raw(fd.currentRatio), cash: raw(fd.totalCash),
      debt: raw(fd.totalDebt), // can include leases, unlike the statements' debt
      // From the statements: financialData.freeCashflow is levered and would disagree with them on the same page
      freeCashflow: annual.findLast(r => r.freeCashFlow != null)?.freeCashFlow ?? null },
    dividend: { rate: raw(sd.dividendRate), yield: first(raw(sd.dividendYield), raw(sd.yield)), payout: raw(sd.payoutRatio),
      exDate: day(first(raw(ce.exDividendDate), raw(sd.exDividendDate))) },
    trading: { beta: first(raw(sd.beta), raw(ks.beta3Year)), low52: raw(sd.fiftyTwoWeekLow), high52: raw(sd.fiftyTwoWeekHigh),
      ma50: raw(sd.fiftyDayAverage), ma200: raw(sd.twoHundredDayAverage), avgVolume: raw(sd.averageVolume) },
    analysts: votes.some(([, n]) => n) || raw(fd.targetMeanPrice) != null ? {
      count: raw(fd.numberOfAnalystOpinions), low: raw(fd.targetLowPrice), mean: raw(fd.targetMeanPrice),
      median: raw(fd.targetMedianPrice), high: raw(fd.targetHighPrice), votes: Object.fromEntries(votes),
    } : null,
    earnings: {
      nextDate: day(ce.earnings?.earningsDate?.[0]), estimated: !!ce.earnings?.isEarningsDateEstimate, epsEstimate: raw(ce.earnings?.earningsAverage),
      history: (s.earningsHistory?.history || []).filter(h => raw(h.epsActual) != null).map(h => ({
        quarter: day(h.quarter), actual: raw(h.epsActual), estimate: raw(h.epsEstimate), surprise: raw(h.surprisePercent), currency: text(h.currency) })),
    },
    annual, quarterly, peHistory: peHistory(series), capital: { ...capital(series, annual), shares: raw(ks.impliedSharesOutstanding) }, // shares of every class
    fund: isFund ? {
      family: first(text(fp.family), text(ks.fundFamily)), category: first(text(fp.categoryName), text(ks.category)),
      expenseRatio: first(raw(fees.annualReportExpenseRatio), raw(ks.annualReportExpenseRatio)), assets: raw(sd.totalAssets),
      return3y: raw(ks.threeYearAverageReturn), return5y: raw(ks.fiveYearAverageReturn),
      holdings: (th.holdings || []).map(h => ({ symbol: text(h.symbol), name: text(h.holdingName) || text(h.symbol), weight: raw(h.holdingPercent) }))
        .filter(h => h.name && h.weight != null),
      sectors: (th.sectorWeightings || []).flatMap(o => Object.entries(o)).map(([k, v]) => ({ name: SECTORS[k] || k, weight: raw(v) }))
        .filter(x => x.weight > 0).sort((a, b) => b.weight - a.weight),
    } : null,
    news: (search?.news || []).filter(n => webUrl(n.link) && n.title && (n.relatedTickers || []).includes(symbol)).slice(0, 8)
      .map(n => ({ title: n.title, publisher: n.publisher || "", link: n.link, at: n.providerPublishTime ? n.providerPublishTime * 1000 : null })),
  };
  // A depositary receipt of an ETF (E1VFVN3001.BK) is listed as a company, with the figures of the firm that
  // issued it. They say nothing about the ETF, so only the price is kept.
  data.etfReceipt = quoteType === "EQUITY" && /\bETF\b/.test(data.name);
  if (data.etfReceipt) {
    const blank = o => Object.fromEntries(Object.keys(o).map(k => [k, null]));
    for (const k of ["valuation", "margins", "growth", "health"]) data[k] = blank(data[k]);
    Object.assign(data.profile, { sector: null, industry: null });
    Object.assign(data, { annual: [], quarterly: [], peHistory: [], capital: null, analysts: null, earnings: { ...data.earnings, nextDate: null, epsEstimate: null, history: [] } });
  }
  return data;
}

// ---- Cache ----
// Each source has its own age limit, since statements change once a quarter and news all day. Answers are saved per symbol
// through read / write, so they survive a restart.
const MIN = 60e3, HOUR = 60 * MIN;
const MAX_AGE = { series: 24 * HOUR, summary: 6 * HOUR, search: HOUR };
const RETRY = 2 * MIN; // after a failed request, and the least time between two manual refreshes
const SOURCES = { series: fetchSeries, summary: fetchSummary, search: fetchSearch };

/** Keeps the newest `max` entries of a Map. */
const keep = (map, key, value, max = 300) => {
  map.delete(key);
  map.set(key, value);
  if (map.size > max) map.delete(map.keys().next().value);
};

/**
 * read(symbol) → what write(symbol, entry) saved, or null. → get(symbol, { fresh }): the insight object, or null for an
 * unknown symbol; throws when nothing is saved and Yahoo can't be reached. `fresh` asks Yahoo again (the refresh button).
 *   fetchedAt  when the figures were fetched · partial  a source failed and there is no older answer to use
 */
export function createInsight({ read, write, sources = SOURCES, now = Date.now }) {
  const memory = new Map();  // symbol → { series: { at, data }, summary: …, search: … }
  const failed = new Map();  // symbol + source → time of the last failure
  const running = new Map(); // symbol → promise, so simultaneous requests share one download

  async function load(symbol, fresh) {
    const entry = { ...(memory.get(symbol) || read(symbol)) };
    let changed = false, error = null;
    await Promise.all(Object.entries(sources).map(async ([name, fetchSource]) => {
      const old = entry[name], key = symbol + " " + name;
      const current = name !== "series" || old?.v === SERIES_VERSION;
      if (old && current && now() - old.at < (fresh ? RETRY : MAX_AGE[name])) return;
      if (now() - (failed.get(key) ?? -Infinity) < (fresh ? 0 : RETRY)) { if (!old) error ||= new Error("no answer, try again in a few minutes"); return; }
      try {
        entry[name] = { at: now(), data: await fetchSource(symbol), ...(name === "series" && { v: SERIES_VERSION }) };
        failed.delete(key);
        changed = true;
      } catch (e) {
        keep(failed, key, now());
        if (!old) error ||= e; // an older answer is better than none
      }
    }));
    const data = normalizeInsight(symbol, { series: entry.series?.data, summary: entry.summary?.data, search: entry.search?.data });
    if (!data) {
      if (error) throw error;
      return null;
    }
    if (changed) {
      keep(memory, symbol, entry);
      try { write(symbol, entry); } catch { /* disk full or read-only: the copy in memory still works */ }
    }
    const at = (entry.summary || entry.series || entry.search).at;
    return { ...data, partial: !!error, fetchedAt: new Date(at).toISOString() };
  }

  return (symbol, { fresh = false } = {}) => {
    if (!running.has(symbol)) running.set(symbol, load(symbol, fresh).finally(() => running.delete(symbol)));
    return running.get(symbol);
  };
}

// ---- Market rates ----
const rates = new Map(); // Yahoo symbol → { value, at }
/** The latest value of "^TNX" or "TWDUSD=X", kept for 6 hours; null when Yahoo has never answered. */
async function marketRate(symbol) {
  const old = rates.get(symbol);
  if (old && Date.now() - old.at < (old.value == null ? RETRY : 6 * HOUR)) return old.value;
  let value = null;
  try { value = raw((await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`))?.chart?.result?.[0]?.meta?.regularMarketPrice); } catch { /* the older one below */ }
  rates.set(symbol, { value: value ?? old?.value ?? null, at: Date.now() });
  return rates.get(symbol).value;
}

const CENTS = { GBp: "GBP", ZAc: "ZAR", ILA: "ILS" }; // shares quoted in a hundredth of the currency
/** riskFree: the 10-year US yield (0.05). major: one unit of the statements' currency in the price's main currency (GBP); fx: in the unit of the price (pence). */
export async function getRates({ currency, financialCurrency }, rate = marketRate) {
  const main = CENTS[currency] || currency, from = financialCurrency || main;
  const [tnx, major] = await Promise.all([rate("^TNX"), !main ? null : from === main ? 1 : rate(`${from}${main}=X`)]);
  return { riskFree: tnx > 0 ? tnx / 100 : null, major, fx: major && major * (CENTS[currency] ? 100 : 1) };
}

// ---- Prices within the day ----
// range → [Yahoo's range, interval, how long an answer is used while the market is open]
const INTRADAY = { "1d": ["1d", "2m", MIN], "5d": ["5d", "15m", 5 * MIN], "1m": ["1mo", "30m", 15 * MIN], "3m": ["3mo", "1h", 30 * MIN] };
export const isIntraday = range => Object.hasOwn(INTRADAY, range);
const intraday = new Map(); // "AAPL 1d" → { data, at }

/** → { points: [{ t (ms), close }], previousClose, timezone, session: { start, end } of the last trading day (ms) } */
export async function getIntraday(symbol, range) {
  const key = symbol + " " + range, [span, interval, ttl] = INTRADAY[range];
  const old = intraday.get(key), age = old ? Date.now() - old.at : Infinity;
  // Prices fetched after the close stay the same until the next session, which is looked for every half hour
  if (age < (old?.data.session && old.at > old.data.session.end ? 30 * MIN : ttl)) return old.data;
  const result = (await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`
    + `?range=${span}&interval=${interval}&includePrePost=false`))?.chart?.result?.[0];
  const close = result?.indicators?.quote?.[0]?.close || [];
  const points = (result?.timestamp || []).map((t, i) => ({ t: t * 1000, close: close[i] })).filter(p => p.close != null);
  if (points.length < 2) throw new Error("no prices");
  const last = result.meta.tradingPeriods?.at?.(-1)?.[0];
  const data = {
    points, previousClose: raw(result.meta.chartPreviousClose), timezone: result.meta.exchangeTimezoneName || "UTC",
    session: last ? { start: last.start * 1000, end: last.end * 1000 } : null,
  };
  keep(intraday, key, { data, at: Date.now() });
  return data;
}
