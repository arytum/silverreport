"use client";
import { memo, useEffect, useMemo, useState } from "react";
import type { Factor, Report, Signal } from "@/lib/data";
import { CATEGORIES } from "@/lib/data";
import { factorValue, linkWords, monthLabel, num, pct, price, signed, ts } from "@/lib/format";
import { TimeChart } from "./TimeChart";
import { SignalBadge } from "./SignalBadge";
import { SupplyDemandChart } from "./SupplyDemandChart";

const RANGES = [
  { id: "30Y", n: 9999 },
  { id: "10Y", n: 121 },
  { id: "5Y", n: 61 },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

function verdictText(f: Factor) {
  const { change6: c, z, signal, corrAll } = f.stats;
  if (c == null || z == null) return null;
  const amount = f.change === "pct" ? `${Math.abs(c).toFixed(1)}%` : `${Math.abs(c).toFixed(f.decimals)}${f.unit === "%" || f.unit === "pts" ? " points" : ""}`;
  const moved = c === 0 ? "was flat" : `${c > 0 ? "rose" : "fell"} ${amount}`;
  const size = Math.abs(z) <= 0.5 ? "about normal for it" : z > 0 ? (c > 0 ? "a bigger rise than usual" : "a smaller fall than usual") : c > 0 ? "a smaller rise than usual" : "a bigger fall than usual";
  const first = `Over the last six months it ${moved}, ${size}.`;
  if (signal === "mixed") return `${first} Its link to silver is too weak to call it either way.`;
  if (signal === "neutral") return `${first} Not enough of a move to count for or against silver.`;
  return `${first} It tends to move ${corrAll! > 0 ? "with" : "against"} silver, so that ${signal === "tailwind" ? "supports" : "weighs on"} the price.`;
}

function changeText(f: Factor) {
  const c = f.stats.change12;
  if (c == null) return "n/a";
  if (f.change === "pct") return pct(c);
  return `${signed(c, f.decimals)}${f.unit === "%" || f.unit === "pts" ? " pts" : ""}`;
}

type Props = Pick<Report, "months" | "silver" | "recession" | "factors" | "supplyDemand"> & { sdSignal: Signal };

export function Factors({ months, silver, recession, factors, supplyDemand, sdSignal }: Props) {
  const [cat, setCat] = useState<string>("All");
  const [range, setRange] = useState<RangeId>("30Y");

  // a link to a specific factor must always land, even if a filter is hiding it
  useEffect(() => {
    const onHash = () => {
      if (location.hash.startsWith("#f-")) {
        setCat("All");
        requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const n = RANGES.find((r) => r.id === range)!.n;
  const from = Math.max(0, months.length - n);
  const xs = useMemo(() => months.slice(from).map(ts), [months, from]);
  const labels = useMemo(() => months.slice(from).map(monthLabel), [months, from]);
  const silverS = useMemo(() => silver.slice(from), [silver, from]);
  const shade = useMemo(() => recession.slice(from), [recession, from]);

  const cats = ["All", ...CATEGORIES];
  const shown = cat === "All" ? CATEGORIES : CATEGORIES.filter((c) => c === cat);

  return (
    <div>
      <div className="sticky top-[52px] z-20 -mx-4 border-b border-line bg-page/90 px-4 py-2.5 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="no-scrollbar -mx-1 flex flex-1 gap-1.5 overflow-x-auto px-1" role="group" aria-label="Filter by category">
            {cats.map((c) => (
              <button
                key={c}
                onClick={() => setCat(c)}
                aria-pressed={cat === c}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors ${cat === c ? "border-ink bg-ink text-page" : "border-line bg-surface text-ink-2 hover:text-ink"}`}
              >
                {c}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Chart range" className="inline-flex shrink-0 rounded-full bg-mute-bg p-1">
            {RANGES.map((r) => (
              <button
                key={r.id}
                onClick={() => setRange(r.id)}
                aria-pressed={range === r.id}
                className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${range === r.id ? "bg-surface text-ink shadow-sm" : "text-ink-2"}`}
              >
                {r.id}
              </button>
            ))}
          </div>
        </div>
      </div>

      {shown.map((c) => (
        <div key={c} className="mt-10">
          <h3 className="font-display text-[24px] font-medium">{c}</h3>
          <div className="mt-4 grid gap-5 lg:grid-cols-2">
            {factors.filter((f) => f.category === c).map((f) => (
              <FactorCard key={f.id} f={f} from={from} xs={xs} labels={labels} silver={silverS} shade={shade} />
            ))}
            {c === "Supply & demand" && <SupplyDemandCard sd={supplyDemand} signal={sdSignal} />}
          </div>
        </div>
      ))}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-medium uppercase tracking-wider text-ink-3">{label}</div>
      <div className="tnum mt-0.5 text-[17px] font-semibold">{value}</div>
      {sub && <div className="text-[12px] leading-snug text-ink-2">{sub}</div>}
    </div>
  );
}

const FactorCard = memo(function FactorCard({ f, from, xs, labels, silver, shade }: { f: Factor; from: number; xs: number[]; labels: string[]; silver: number[]; shade: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const ys = useMemo(() => f.values.slice(from), [f, from]);
  const lw = linkWords(f.stats.corrAll);
  const verdict = verdictText(f);
  const s = f.stats;
  const lastIdx = useMemo(() => { let i = ys.length - 1; while (i > 0 && ys[i] == null) i--; return i; }, [ys]);
  const i = hover ?? lastIdx;
  const fv = ys[i];
  const axisFmt = (v: number) => {
    const a = Math.abs(v);
    const body = a >= 10000 ? `${(v / 1000).toFixed(0)}k` : a >= 1000 ? `${(v / 1000).toFixed(1)}k` : a >= 100 ? v.toFixed(0) : Number(v.toFixed(2)).toString();
    return f.unit === "%" ? `${body}%` : f.unit.startsWith("$") ? `$${body}` : body;
  };

  return (
    <article id={`f-${f.id}`} className="scroll-mt-32 rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-[19px] leading-tight font-semibold">{f.name}</h4>
          <div className="mt-0.5 text-[13px] text-ink-2">{f.series}</div>
        </div>
        <SignalBadge signal={s.signal} />
      </header>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-2">{f.why}</p>

      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4">
        <Stat label="Now" value={factorValue(s.latest, f.unit, f.decimals)} sub={`${changeText(f)} in 12 months`} />
        <Stat label="Link to silver" value={`${lw.strength}${s.corrAll != null ? ` (${signed(s.corrAll)})` : ""}`} sub={lw.detail} />
        {s.silverWhenUp != null && s.silverWhenDown != null ? (
          <>
            <Stat label="Silver, in years it rose" value={pct(s.silverWhenUp)} sub="average 12-month silver return" />
            <Stat label="Silver, in years it fell" value={pct(s.silverWhenDown)} sub="average 12-month silver return" />
          </>
        ) : (
          <div className="col-span-2 text-[13px] text-ink-2">
            This has risen in {s.monthsUp} of {s.monthsUp + s.monthsDown} rolling 12-month periods, so there is no meaningful &ldquo;falling&rdquo; case to compare.
          </div>
        )}
      </div>

      {verdict && (
        <p className="mt-4 rounded-xl bg-mute-bg px-3.5 py-3 text-[14px] leading-relaxed text-ink-2">
          <strong className="font-semibold text-ink">Today: </strong>{verdict}
        </p>
      )}

      <div className="mt-4 border-t border-line pt-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
          <span className="text-ink-2">{labels[i]}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-silver" /><span className="text-ink-2">Silver</span> <span className="tnum font-semibold">{price(silver[i])}</span></span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-factor" /><span className="text-ink-2">{f.name}</span> <span className="tnum font-semibold">{fv != null ? factorValue(fv, f.unit, f.decimals) : "no data"}</span></span>
        </div>
        <TimeChart xs={xs} ys={silver} color="var(--silver)" height={120} log showX={false} fmt={(v) => `$${v}`} hover={hover} onHover={setHover} shade={shade} label={`Silver price since ${labels[0]}`} />
        <TimeChart xs={xs} ys={ys} color="var(--factor)" height={150} fmt={axisFmt} hover={hover} onHover={setHover} shade={shade} label={`${f.series} since ${labels[0]}`} />
      </div>
      <footer className="mt-2 text-[12px] text-ink-3">
        Source: {f.source}. Data from {monthLabel(s.since)} to {monthLabel(s.latestMonth)}.
      </footer>
    </article>
  );
});

function SupplyDemandCard({ sd, signal }: { sd: Report["supplyDemand"]; signal: Signal }) {
  const rows = sd.rows;
  const first = rows[0], last = rows[rows.length - 1];
  const deficits = rows.filter((r) => r.balance < 0);
  const share = (r: (typeof rows)[number]) => (r.solar / r.demand) * 100;
  const indShare = (last.industrial / last.demand) * 100;
  return (
    <article id="f-supply-demand" className="scroll-mt-32 rounded-2xl border border-line bg-surface p-4 sm:p-5 lg:col-span-2">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-[19px] leading-tight font-semibold">Supply, demand and solar</h4>
          <div className="mt-0.5 text-[13px] text-ink-2">World silver supply and demand, million troy ounces per year</div>
        </div>
        <SignalBadge signal={signal} />
      </header>
      <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-ink-2">
        Unlike gold, most silver is used up. In {last.year} industry took {indShare.toFixed(0)}% of all the silver demanded, and solar panels alone took{" "}
        {share(last).toFixed(0)}%, up from {share(first).toFixed(0)}% in {first.year}. Supply has barely changed over the same years, because most silver is mined
        as a by-product of copper, lead, zinc and gold and does not respond quickly to its own price. Demand has been larger than supply
        in {deficits.length} of the last {rows.length} years. These are yearly estimates, so they explain the background to the price, not its month-to-month moves.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 sm:grid-cols-4">
        <Stat label={`Demand, ${last.year}`} value={`${num(last.demand)} Moz`} sub={`supply was ${num(last.supply)} Moz`} />
        <Stat label={last.balance < 0 ? `Shortfall, ${last.year}` : `Surplus, ${last.year}`} value={`${num(Math.abs(last.balance))} Moz`} sub={last.balance < 0 ? "demand above supply" : "supply above demand"} />
        <Stat label="Industrial demand" value={`${num(last.industrial)} Moz`} sub={`${num(first.industrial)} Moz in ${first.year}`} />
        <Stat label="Solar demand" value={`${num(last.solar)} Moz`} sub={`${num(first.solar)} Moz in ${first.year}`} />
      </div>
      <div className="mt-4 border-t border-line pt-3">
        <SupplyDemandChart rows={rows} />
      </div>
      <footer className="mt-2 text-[12px] text-ink-3">
        Source: {sd.source} (compiled by Metals Focus). Demand includes coins and bars bought by investors but not exchange-traded funds. The Institute revises
        earlier years in each edition, so other sources can differ. The current year is added by hand once its survey is published.
      </footer>
    </article>
  );
}
