// Builds data/report.json: 30 years of monthly silver prices, ~20 factors that
// influence silver, statistics on each relationship, and a statistical outlook.
// Run with: npm run data
// Sources: FRED (St. Louis Fed), Yahoo Finance, World Bank Pink Sheet via the
// datahub.io silver-prices and gold-prices datasets, Caldara & Iacoviello
// Geopolitical Risk Index, Silver Institute World Silver Survey (annual, curated).

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as XLSX from "xlsx";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const UA = "Mozilla/5.0 (compatible; silverreport-data/1.0)";
const YEARS = 30;
// Yahoo's silver futures history starts on 30 Aug 2000; the first full month is September.
const FUTURES_FROM = "2000-09";

async function get(url, as = "text", tries = 4) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) throw new Error(`${res.status} for ${url}`);
      const out = as === "json" ? await res.json() : as === "buffer" ? Buffer.from(await res.arrayBuffer()) : await res.text();
      if (as === "text" && out.trim().length < 20) throw new Error(`empty response for ${url}`);
      return out;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastErr;
}

// ---------- fetchers: each returns Map<'YYYY-MM', number> ----------

async function fred(id) {
  const csv = await get(
    `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=1994-01-01&fq=Monthly&fam=avg`,
  );
  const m = new Map();
  for (const line of csv.trim().split("\n").slice(1)) {
    const [d, v] = line.split(",");
    const n = Number(v);
    if (v !== "" && v !== "." && Number.isFinite(n)) m.set(d.slice(0, 7), n);
  }
  if (m.size < 12) throw new Error(`FRED ${id}: too few rows`);
  return m;
}

async function yahoo(symbol, interval = "1mo", from = "1994-01-01") {
  const p1 = Math.floor(new Date(from).getTime() / 1000);
  const p2 = Math.floor(Date.now() / 1000) + 86400;
  const j = await get(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${p1}&period2=${p2}&interval=${interval}`,
    "json",
  );
  const r = j.chart.result[0];
  const close = r.indicators.quote[0].close;
  const rows = [];
  r.timestamp.forEach((t, i) => {
    if (close[i] != null) rows.push([new Date((t + (r.meta.gmtoffset ?? 0)) * 1000).toISOString().slice(0, 10), close[i]]);
  });
  return { rows, meta: r.meta };
}

// Monthly average of daily closes -> Map<'YYYY-MM', number>
function monthlyAvg(rows) {
  const acc = new Map();
  for (const [d, v] of rows) {
    const k = d.slice(0, 7);
    const a = acc.get(k) ?? [0, 0];
    a[0] += v;
    a[1] += 1;
    acc.set(k, a);
  }
  return new Map([...acc].map(([k, [s, n]]) => [k, s / n]));
}

// World Bank "Pink Sheet" monthly average silver price (London fix), $/troy oz,
// as republished by DataHub. Used for the months before futures data exists.
async function silverMonthlyHistory() {
  const csv = await get("https://raw.githubusercontent.com/datasets/silver-prices/main/data/monthly.csv");
  const m = new Map();
  for (const line of csv.trim().split("\n").slice(1)) {
    const [d, v] = line.split(",");
    if (v !== "" && Number.isFinite(Number(v))) m.set(d.slice(0, 7), Number(v));
  }
  if (m.size < 600) throw new Error("silver history: too few rows");
  return m;
}

// Monthly average gold price, extended with futures for months the file does not cover yet.
async function goldMonthly() {
  const [csv, fut] = await Promise.all([
    get("https://raw.githubusercontent.com/datasets/gold-prices/main/data/monthly.csv"),
    yahoo("GC=F", "1d", "2000-08-01"),
  ]);
  const m = new Map();
  for (const line of csv.trim().split("\n").slice(1)) {
    const [d, v] = line.split(",");
    if (Number.isFinite(Number(v))) m.set(d.slice(0, 7), Number(v));
  }
  for (const [k, v] of monthlyAvg(fut.rows)) if (!m.has(k) && k > "2020-01") m.set(k, v);
  return m;
}

async function gpr() {
  const buf = await get("https://www.matteoiacoviello.com/gpr_files/data_gpr_export.xls", "buffer");
  const wb = XLSX.read(buf, { cellDates: true });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
  const m = new Map();
  for (const r of rows) {
    if (!(r.month instanceof Date) || !Number.isFinite(r.GPR)) continue;
    // add 12h so timezone conversion never shifts the month
    const d = new Date(r.month.getTime() + 12 * 3600 * 1000);
    m.set(d.toISOString().slice(0, 7), r.GPR);
  }
  return m;
}

// Silver Institute, World Silver Survey: annual supply and demand in million
// troy ounces. Updated by hand once a year. balance = supply minus demand.
// Figures below are from the "Silver Supply and Demand" table in World Silver
// Survey 2026 (Metals Focus for the Silver Institute, April 2026). Earlier years
// are left out because that table starts in 2017 and older editions use a
// different basis for recycling.
const SUPPLY_DEMAND = [
  // [year, supply, demand, industrial, solar, balance]
  [2017, 1024.7, 971.5, 528.0, 99.3, 53.3],
  [2018, 1014.7, 999.7, 525.8, 87.0, 15.0],
  [2019, 1016.9, 1005.8, 525.4, 74.9, 11.1],
  [2020, 981.6, 929.0, 511.9, 82.8, 52.5],
  [2021, 1018.7, 1102.4, 564.1, 88.9, -83.7],
  [2022, 1030.1, 1284.1, 592.3, 118.1, -254.0],
  [2023, 997.0, 1197.0, 657.1, 192.7, -200.1],
  [2024, 1019.6, 1157.4, 679.0, 197.5, -137.9],
  [2025, 1090.4, 1130.6, 657.4, 186.6, -40.3],
];
const SUPPLY_DEMAND_SOURCE = "Silver Institute, World Silver Survey 2026";

// ---------- helpers ----------

const round = (v, d = 2) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a) => {
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
};
function corr(xs, ys) {
  const p = [];
  for (let i = 0; i < xs.length; i++) if (xs[i] != null && ys[i] != null) p.push([xs[i], ys[i]]);
  if (p.length < 24) return null;
  const mx = mean(p.map((q) => q[0]));
  const my = mean(p.map((q) => q[1]));
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of p) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
// change over `lag` months: 'pct' -> percent change, 'diff' -> simple difference
function change(values, lag, kind) {
  return values.map((v, i) => {
    const p = values[i - lag];
    if (v == null || p == null) return null;
    return kind === "pct" ? (p > 0 ? (v / p - 1) * 100 : null) : v - p;
  });
}
function monthRange(start, end) {
  const out = [];
  let [y, m] = start.split("-").map(Number);
  for (;;) {
    const k = `${y}-${String(m).padStart(2, "0")}`;
    out.push(k);
    if (k === end) break;
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}
const align = (map, months) => months.map((k) => map.get(k) ?? null);
function forwardFill(arr, limit) {
  let last = null, age = 0;
  return arr.map((v) => {
    if (v != null) { last = v; age = 0; return v; }
    age++;
    return last != null && age <= limit ? last : null;
  });
}

// ---------- factor definitions ----------
// change: how a "move" in the factor is measured (pct = % change, diff = point change)

const FACTORS = [
  // Gold & precious metals
  { id: "gold", name: "Gold", series: "Gold price, monthly average", category: "Gold & precious metals", unit: "$/oz", change: "pct", decimals: 0, src: "World Bank via DataHub gold-prices; Yahoo Finance GC=F", load: (ctx) => ctx.gold,
    theory: "direct",
    why: "Silver's closest relative, and the biggest single influence on its price. Investors buy both for the same reasons: falling interest rates, a weaker dollar, distrust of paper money. Silver usually follows gold's direction but moves further, up and down." },
  { id: "gold-silver-ratio", name: "Gold-to-silver ratio", series: "Ounces of silver that one ounce of gold buys", category: "Gold & precious metals", unit: "ratio", change: "pct", decimals: 1, src: "Gold price divided by silver price (sources as above)", load: (ctx) => new Map([...ctx.gold].filter(([k]) => ctx.silver.get(k)).map(([k, v]) => [k, v / ctx.silver.get(k)])),
    theory: "inverse",
    why: "How many ounces of silver it takes to buy one ounce of gold. A high ratio means silver is cheap next to gold; a low one means it is expensive. Because silver is in the calculation, the ratio falls whenever silver outruns gold, so read this as a measure of how stretched silver is, not as a separate cause." },
  { id: "platinum", name: "Platinum", series: "Platinum futures price", category: "Gold & precious metals", unit: "$/oz", change: "pct", decimals: 0, src: "Yahoo Finance PL=F", load: async () => dropFirst(monthlyAvg((await yahoo("PL=F", "1d")).rows)),
    theory: "direct",
    why: "The other precious metal that is mostly used by industry, mainly in car exhaust systems. Like silver it is part investment, part raw material, so the two often respond to the same mix of investor mood and factory demand." },

  // Industrial demand
  { id: "industrial-production", name: "US industrial production", series: "Industrial production index (2017 = 100)", category: "Industrial demand", unit: "index", change: "pct", decimals: 1, src: "FRED INDPRO", load: () => fred("INDPRO"),
    theory: "direct",
    why: "The output of US factories, mines and utilities. More than half of the silver used each year goes into industrial products, so busy factories mean more silver bought. The US is only one part of world industry, so treat this as a rough gauge." },
  { id: "manufacturing-activity", name: "Manufacturing activity", series: "Philadelphia Fed manufacturing survey, current activity", category: "Industrial demand", unit: "index", change: "diff", decimals: 1, src: "FRED GACDFSA066MSFRBPHI", load: () => fred("GACDFSA066MSFRBPHI"),
    theory: "direct",
    why: "A monthly survey that asks manufacturers whether business is getting better or worse. Above zero means more firms report growth than decline. It turns earlier than production figures, so it gives an early read on factory demand for metals." },
  { id: "electronics", name: "Chips and electronics output", series: "US semiconductor and electronic component production (2017 = 100)", category: "Industrial demand", unit: "index", change: "pct", decimals: 1, src: "FRED IPG3344S", load: () => fred("IPG3344S"),
    theory: "direct",
    why: "Silver conducts electricity better than any other metal, so it is in almost every circuit, switch and solar cell. This index tracks US output of semiconductors and electronic parts, the category that includes solar cells. It is a proxy for electronics demand, not a count of silver used." },
  { id: "global-growth", name: "Global growth signal", series: "OECD leading indicator for the G7 economies", category: "Industrial demand", unit: "index", change: "diff", decimals: 2, src: "FRED G7LOLITOAASTSAM", load: () => fred("G7LOLITOAASTSAM"),
    theory: "direct",
    why: "A composite built by the OECD to flag turning points in the seven largest advanced economies. Above 100 points to faster growth than usual, below 100 to slower. It stands in here for world industrial demand, though it leaves out China, the largest silver user." },
  { id: "copper", name: "Copper", series: "Global copper price", category: "Industrial demand", unit: "$/t", change: "pct", decimals: 0, src: "FRED PCOPPUSDM", load: () => fred("PCOPPUSDM"),
    theory: "direct",
    why: "The classic industrial metal. Copper rises when world factories and builders are busy, and much silver is mined as a by-product of copper, lead and zinc. When copper and silver rise together, industry is usually the reason." },

  // Rates & the Fed
  { id: "real-yield", name: "Real interest rates", series: "10-year TIPS yield", category: "Rates & the Fed", unit: "%", change: "diff", decimals: 2, src: "FRED DFII10", load: () => fred("DFII10"),
    theory: "inverse",
    why: "Silver pays no interest. When inflation-adjusted yields on safe bonds rise, holding silver costs more in missed income; when they fall or go negative, silver looks better. This works on silver the same way it works on gold." },
  { id: "treasury-10y", name: "10-year Treasury yield", series: "10-year Treasury yield", category: "Rates & the Fed", unit: "%", change: "diff", decimals: 2, src: "FRED DGS10", load: () => fred("DGS10"),
    theory: "mixed",
    why: "The headline borrowing rate for the US government. Higher yields make bonds a stronger rival to silver as a place to put money, but yields also rise when the economy is strong, which is good for industrial demand. The two effects pull in opposite directions." },
  { id: "fed-funds", name: "Fed policy rate", series: "Effective federal funds rate", category: "Rates & the Fed", unit: "%", change: "diff", decimals: 2, src: "FRED FEDFUNDS", load: () => fred("FEDFUNDS"),
    theory: "mixed",
    why: "The Federal Reserve's overnight rate sets the tone for every other rate. Cuts lower the cost of holding silver, but the Fed usually cuts because the economy is weakening, which hurts the industrial side of demand." },

  // Dollar & money
  { id: "dollar", name: "US dollar strength", series: "Broad trade-weighted dollar index", category: "Dollar & money", unit: "index", change: "pct", decimals: 1, src: "FRED DTWEXBGS, TWEXBMTH", load: dollar,
    theory: "inverse",
    why: "Silver is priced in dollars worldwide. A stronger dollar makes it more expensive for everyone paying in other currencies, which cools demand. A weaker dollar does the opposite." },
  { id: "m2", name: "Money supply", series: "US M2 money stock", category: "Dollar & money", unit: "$tn", change: "pct", decimals: 2, scale: 1e-3, src: "FRED M2SL", load: () => fred("M2SL"),
    theory: "direct",
    why: "The total amount of dollars in circulation and in bank accounts. The argument is that more dollars chasing a limited supply of metal should lift its price over time. For silver the month-to-month evidence is thin." },

  // Inflation
  { id: "inflation", name: "Inflation", series: "US CPI, year-over-year", category: "Inflation", unit: "%", change: "diff", decimals: 1, src: "FRED CPIAUCSL", load: cpiYoY,
    theory: "direct",
    why: "Precious metals are bought to hold value while paper money loses purchasing power. Rising inflation also tends to arrive with a hot economy and high commodity prices, both of which help silver." },
  { id: "inflation-expectations", name: "Inflation expectations", series: "10-year breakeven inflation rate", category: "Inflation", unit: "%", change: "diff", decimals: 2, src: "FRED T10YIE", load: () => fred("T10YIE"),
    theory: "direct",
    why: "What bond investors expect inflation to average over the next ten years. Markets move on expectations, and this measure also rises when investors turn optimistic about growth, so it captures both sides of silver's character." },
  { id: "oil", name: "Crude oil", series: "WTI crude oil spot price", category: "Inflation", unit: "$/bbl", change: "pct", decimals: 2, src: "FRED WTISPLC", load: () => fred("WTISPLC"),
    theory: "direct",
    why: "Oil feeds into the price of almost everything, so oil spikes raise inflation fears. Energy is also a large cost of mining and refining silver, and oil and metals often rise together in a commodity boom." },

  // Fear & markets
  { id: "sp500", name: "US stocks", series: "S&P 500 index", category: "Fear & markets", unit: "index", change: "pct", decimals: 0, src: "Yahoo Finance ^GSPC", load: async () => monthlyAvg((await yahoo("^GSPC", "1d")).rows),
    theory: "mixed",
    why: "Stocks rise when investors are confident about the economy. Gold often ignores that, but silver's industrial side means it can rise with stocks in a boom and fall with them in a slump." },
  { id: "vix", name: "Stock market fear", series: "VIX volatility index", category: "Fear & markets", unit: "index", change: "diff", decimals: 1, src: "FRED VIXCLS", load: () => fred("VIXCLS"),
    theory: "mixed",
    why: "The VIX measures how much turbulence traders expect in US stocks. Silver is sometimes called a safe haven, but in a real panic it has often fallen with other industrial commodities as investors raise cash." },
  { id: "credit-spreads", name: "Credit stress", series: "Baa corporate bond spread over Treasuries", category: "Fear & markets", unit: "pts", change: "diff", decimals: 2, src: "FRED BAA10Y", load: () => fred("BAA10Y"),
    theory: "mixed",
    why: "The extra yield investors demand to lend to companies instead of the government. A widening spread signals worry about defaults and recession. That worry can help gold, but it points to weaker factory demand for silver." },
  { id: "geopolitical-risk", name: "Geopolitical risk", series: "Caldara-Iacoviello GPR index", category: "Fear & markets", unit: "index", change: "diff", decimals: 0, src: "Caldara & Iacoviello", load: gpr,
    theory: "direct",
    why: "An index built from newspaper coverage of wars, terrorism and international tension. Crises can send investors toward precious metals, though silver's response has been smaller and less dependable than gold's." },
];

function dropFirst(m) {
  // the first month of a futures history is usually a partial month
  const k = [...m.keys()].sort()[0];
  m.delete(k);
  return m;
}
async function dollar() {
  const [neu, old] = await Promise.all([fred("DTWEXBGS"), fred("TWEXBMTH")]);
  // splice the discontinued goods-only index onto the current broad index
  const k = "2006-01";
  const ratio = neu.get(k) / old.get(k);
  const m = new Map(neu);
  for (const [d, v] of old) if (d < k) m.set(d, v * ratio);
  return m;
}
async function cpiYoY() {
  const cpi = await fred("CPIAUCSL");
  const m = new Map();
  for (const [d, v] of cpi) {
    const prev = cpi.get(`${Number(d.slice(0, 4)) - 1}${d.slice(4)}`);
    if (prev) m.set(d, (v / prev - 1) * 100);
  }
  return m;
}

// ---------- build ----------

async function main() {
  console.log("Fetching silver…");
  const [hist, daily, cpi, usrec, goldMap] = await Promise.all([
    silverMonthlyHistory(),
    yahoo("SI=F", "1d", "2000-08-01"),
    fred("CPIAUCSL"),
    fred("USREC"),
    goldMonthly(),
  ]);

  // Monthly silver: World Bank monthly averages before futures data exists,
  // then the monthly average of daily futures closes. No rescaling is applied
  // at the join; the overlap check below records how closely the two agree.
  const dailyMonthly = monthlyAvg(daily.rows);
  const silverMap = new Map();
  for (const [k, v] of hist) if (k < FUTURES_FROM) silverMap.set(k, v);
  for (const [k, v] of dailyMonthly) if (k >= FUTURES_FROM) silverMap.set(k, v);
  for (const [k, v] of hist) if (!silverMap.has(k)) silverMap.set(k, v);
  const ratios = [];
  for (const [k, v] of dailyMonthly) if (k >= FUTURES_FROM && hist.has(k)) ratios.push(v / hist.get(k));
  if (ratios.length < 120) throw new Error("silver join: overlap too short to check");
  const joinRatio = mean(ratios);
  if (Math.abs(joinRatio - 1) > 0.02) throw new Error(`silver join: futures and World Bank series differ by ${((joinRatio - 1) * 100).toFixed(1)}%`);

  const lastDaily = daily.rows[daily.rows.length - 1];
  const endMonth = lastDaily[0].slice(0, 7);
  const [ey, em] = endMonth.split("-").map(Number);
  // one extra year before the window so year-over-year changes exist from month one
  const padStart = `${ey - YEARS - 1}-${String(em).padStart(2, "0")}`;
  const allMonths = monthRange(padStart, endMonth);
  const off = 12;
  const months = allMonths.slice(off);

  const silverAll = align(silverMap, allMonths);
  if (silverAll.some((v) => v == null)) throw new Error("gap in monthly silver series");
  const silverYoY = change(silverAll, 12, "pct");

  // Inflation-adjusted silver in today's dollars
  const cpiAll = forwardFill(align(cpi, allMonths), 3);
  const cpiLast = cpiAll.filter((v) => v != null).at(-1);
  const silverReal = silverAll.map((g, i) => (cpiAll[i] ? (g * cpiLast) / cpiAll[i] : null));

  const ctx = { silver: silverMap, gold: goldMap };
  const factors = [];
  for (const f of FACTORS) {
    console.log(`Fetching ${f.name}…`);
    const map = await f.load(ctx);
    let vals = align(map, allMonths).map((v) => (v == null ? null : v * (f.scale ?? 1)));
    vals = forwardFill(vals, f.fill ?? 0);
    const yoy = change(vals, 12, f.change);

    const span = (from) => [silverYoY.slice(from), yoy.slice(from)];
    const corrAll = corr(...span(off));
    const corr10 = corr(...span(allMonths.length - 120));

    // silver's average 12-month return when the factor rose vs fell over the same 12 months
    const up = [], down = [];
    for (let i = off; i < allMonths.length; i++) {
      if (yoy[i] == null || silverYoY[i] == null) continue;
      (yoy[i] > 0 ? up : down).push(silverYoY[i]);
    }

    // where it stands now: latest 6-month move versus its own history
    const ch6 = change(vals, 6, f.change);
    const hist6 = ch6.slice(off).filter((v) => v != null);
    let li = vals.length - 1;
    while (li > 0 && vals[li] == null) li--;
    const z = ch6[li] != null && hist6.length > 24 ? (ch6[li] - mean(hist6)) / sd(hist6) : null;
    const dir = corrAll == null || Math.abs(corrAll) < 0.15 ? 0 : Math.sign(corrAll);
    const push = z == null ? 0 : dir * z;
    const signal = dir === 0 || z == null ? "mixed" : push > 0.5 ? "tailwind" : push < -0.5 ? "headwind" : "neutral";
    const first = vals.findIndex((v, i) => i >= off && v != null);

    factors.push({
      id: f.id, name: f.name, series: f.series, category: f.category, unit: f.unit,
      change: f.change, decimals: f.decimals, source: f.src, theory: f.theory, why: f.why,
      values: vals.slice(off).map((v) => round(v, Math.max(f.decimals, 2))),
      stats: {
        corrAll: round(corrAll), corr10: round(corr10),
        silverWhenUp: up.length >= 12 ? round(mean(up), 1) : null,
        silverWhenDown: down.length >= 12 ? round(mean(down), 1) : null,
        monthsUp: up.length, monthsDown: down.length,
        latest: round(vals[li], Math.max(f.decimals, 2)), latestMonth: allMonths[li],
        change6: round(ch6[li], 2), change12: round(yoy[li], 2), z: round(z),
        signal, since: allMonths[first],
      },
    });
  }

  // Supply and demand (annual): each year's figures next to silver's average price that year
  const yearAvg = (y) => {
    const v = allMonths.map((k, i) => (k.startsWith(String(y)) ? silverAll[i] : null)).filter((x) => x != null);
    return v.length ? mean(v) : null;
  };
  const sdRows = SUPPLY_DEMAND.map(([year, supply, demand, industrial, solar, balance]) => ({ year, supply, demand, industrial, solar, balance, silver: round(yearAvg(year), 2) }));

  // ---------- outlook: what silver's own 30-year history implies ----------
  const win = silverAll.slice(off - 1);
  const logRet = win.slice(1).map((v, i) => Math.log(v / win[i]));
  const mu = mean(logRet), sigma = sd(logRet);
  // gold's monthly variability over the same months, for comparison in the copy
  const goldWin = align(goldMap, allMonths).slice(off - 1);
  const goldRet = goldWin.slice(1).map((v, i) => (v && goldWin[i] ? Math.log(v / goldWin[i]) : null)).filter((v) => v != null);
  const last = lastDaily[1];
  const Z = { p10: -1.2816, p25: -0.6745, p50: 0, p75: 0.6745, p90: 1.2816 };
  const cone = [];
  for (let m = 0; m <= 24; m++) {
    const row = { m };
    for (const [k, z] of Object.entries(Z)) row[k] = round(last * Math.exp(mu * m + z * sigma * Math.sqrt(m)), 2);
    cone.push(row);
  }
  const yoyWin = silverYoY.slice(off).filter((v) => v != null).sort((a, b) => a - b);
  const q = (p) => yoyWin[Math.min(yoyWin.length - 1, Math.floor(p * yoyWin.length))];
  const history12 = {
    windows: yoyWin.length,
    shareUp: round((yoyWin.filter((v) => v > 0).length / yoyWin.length) * 100, 0),
    median: round(q(0.5), 1), worst: round(yoyWin[0], 1), best: round(yoyWin.at(-1), 1),
    p10: round(q(0.1), 1), p90: round(q(0.9), 1),
  };

  // ---------- headline numbers ----------
  const g = silverAll.slice(off);
  const athI = g.indexOf(Math.max(...g));
  const dailyAth = daily.rows.reduce((a, r) => (r[1] > a[1] ? r : a));
  const fiveYearsAgo = `${ey - 5}-${String(em).padStart(2, "0")}`;
  const report = {
    generatedAt: new Date().toISOString(),
    months,
    silver: g.map((v) => round(v, 3)),
    silverReal: silverReal.slice(off).map((v) => round(v, 2)),
    recession: align(usrec, months).map((v) => (v ? 1 : 0)),
    daily: daily.rows.filter((r) => r[0] >= fiveYearsAgo).map(([d, v]) => [d, round(v, 3)]),
    headline: {
      last: round(last, 3), lastDate: lastDaily[0],
      prev: round(daily.rows.at(-2)[1], 3),
      start: round(g[0], 2), startMonth: months[0],
      cagr: round((Math.pow(last / g[0], 1 / YEARS) - 1) * 100, 1),
      athMonthly: round(g[athI], 2), athMonth: months[athI],
      athDaily: round(dailyAth[1], 2), athDate: dailyAth[0],
      realStart: round(silverReal[off], 2),
    },
    join: { futuresFrom: FUTURES_FROM, overlapMonths: ratios.length, meanRatio: round(joinRatio, 4), maxGap: round(Math.max(...ratios.map((r) => Math.abs(r - 1))) * 100, 1) },
    factors,
    supplyDemand: { rows: sdRows, source: SUPPLY_DEMAND_SOURCE },
    outlook: { mu: round(mu * 100, 3), sigma: round(sigma * 100, 2), goldSigma: round(sd(goldRet) * 100, 2), last: round(last, 2), cone, history12 },
  };

  const out = join(ROOT, "data", "report.json");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report));
  console.log(`Wrote ${out}: ${months[0]} → ${months.at(-1)}, ${factors.length} factors, silver $${last}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
