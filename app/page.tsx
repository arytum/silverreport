import { report, type Signal } from "@/lib/data";
import { dayLabel, linkWords, monthLabel, pct, price, signed, ts } from "@/lib/format";
import { PriceTracker } from "@/components/PriceTracker";
import { Factors } from "@/components/Factors";
import { Logo } from "@/components/Logo";
import { ConeChart } from "@/components/ConeChart";
import { Change } from "@/components/Change";

const NAV = [
  ["Price", "#price"],
  ["Summary", "#summary"],
  ["History", "#history"],
  ["Drivers", "#drivers"],
  ["Factors", "#factors"],
  ["Outlook", "#outlook"],
  ["Sources", "#sources"],
] as const;

// The chapters of the last 30 years. Prices are filled in from the data.
// "ATH" stands for the month of the record monthly average.
const ERAS = [
  { from: null, to: "2001-11", title: "The forgotten metal", text: "Stocks were booming, the dollar was strong and inflation was tame. Silver sat near $5 for years. The one jolt came in early 1998, when Warren Buffett's Berkshire Hathaway revealed it had bought a large stockpile and the price briefly jumped to about $7." },
  { from: "2001-11", to: "2008-03", title: "The commodity boom", text: "A falling dollar and fast growth in China lifted almost every raw material, and silver rose more than fourfold. The first silver exchange-traded fund opened in 2006, which made it easy for ordinary investors to buy." },
  { from: "2008-03", to: "2008-10", title: "The crisis crash", text: "In the 2008 financial crisis silver lost almost half its value in seven months. Gold held up far better over the same months. Investors sold what they could, and factories needed less metal." },
  { from: "2008-10", to: "2011-04", title: "The run toward $50", text: "Near-zero interest rates, money-printing by the Fed and a weak dollar sent investors into precious metals. Silver rose far faster than gold, and daily prices came close to $50 in late April 2011. One ounce of gold then bought fewer ounces of silver than at any other time in these 30 years." },
  { from: "2011-04", to: "2020-03", title: "The long slide", text: "The rally broke within days in May 2011 and silver then fell for years alongside gold, as the dollar strengthened and the Fed moved away from stimulus. It ended in the pandemic panic of March 2020. That spring silver was cheaper compared with gold than at any other time in this data." },
  { from: "2020-03", to: "2024-02", title: "Rebound, then a stall", text: "Silver nearly doubled in five months as governments and central banks poured out stimulus. After that it went sideways for more than three years, mostly between $19 and $28, even though solar panel makers were using more of it and, from 2021, demand ran ahead of supply." },
  { from: "2024-02", to: "ATH", title: "The breakout", text: "Silver roughly quadrupled in under two years. Gold was setting records at the same time, but silver climbed much faster. In October 2025 it passed its 2011 peak, and in late January 2026 daily prices went above $100. The data shows the size of the move; it does not single out one cause." },
  { from: "ATH", to: null, title: "The collapse", text: "The record lasted days. Futures prices fell by almost a third in a single session on January 30, 2026 and kept sliding through the year. Gold has fallen too, though by much less, so silver is again cheap next to gold." },
] as const;

export default function Page() {
  const { months, silver, silverReal, recession, daily, headline: h, factors, supplyDemand, outlook } = report;

  // ---- headline numbers
  const priceOn = (daysAgo: number) => {
    const cut = ts(h.lastDate) - daysAgo * 86400000;
    let v = daily[0][1];
    for (const [d, p] of daily) { if (ts(d) <= cut) v = p; else break; }
    return v;
  };
  const tiles = [
    { label: "1 month", from: priceOn(30) },
    { label: "1 year", from: priceOn(365) },
    { label: "5 years", from: daily[0][1] },
    { label: "30 years", from: h.start },
  ].map((t) => ({ ...t, v: (h.last / t.from - 1) * 100, amount: h.last - t.from }));
  const fromAth = (h.last / h.athDaily - 1) * 100;
  const multiple = h.last / h.start;
  const realMultiple = h.last / h.realStart;

  // ---- scoreboard
  // supply and demand is annual: a shortfall bigger than 5% of demand counts as support, any surplus as a drag
  const sdLast = supplyDemand.rows[supplyDemand.rows.length - 1];
  const sdSignal: Signal = sdLast.balance < -0.05 * sdLast.demand ? "tailwind" : sdLast.balance > 0 ? "headwind" : "neutral";
  const board = [
    ...factors.map((f) => ({ id: f.id, name: f.name, signal: f.stats.signal })),
    { id: "supply-demand", name: "Supply and demand", signal: sdSignal },
  ];
  const tail = board.filter((b) => b.signal === "tailwind");
  const head = board.filter((b) => b.signal === "headwind");
  const rest = board.filter((b) => b.signal === "neutral" || b.signal === "mixed");
  const lean = head.length > tail.length + 1 ? "against" : tail.length > head.length + 1 ? "for" : "balanced";

  // ---- ranking by strength of link
  const ranked = factors.filter((f) => f.stats.corrAll != null).sort((a, b) => Math.abs(b.stats.corrAll!) - Math.abs(a.stats.corrAll!));
  // other precious metals move with silver for the same reasons, so they are not counted as outside drivers
  const METALS = ["gold", "gold-silver-ratio", "platinum"];
  const drivers = ranked.filter((f) => !METALS.includes(f.id));
  const get = (id: string) => factors.find((f) => f.id === id)!;
  const goldF = get("gold"), ratioF = get("gold-silver-ratio"), usdF = get("dollar"), copperF = get("copper");
  const fearIds = ["vix", "credit-spreads"];
  const fear = fearIds.map(get);
  const noLink = ["fed-funds", "treasury-10y", "m2", "industrial-production", "electronics"].map(get).filter((f) => Math.abs(f.stats.corrAll ?? 0) < 0.15);
  // lower-case a factor name for use mid-sentence, keeping names such as US and Fed
  const lc = (n: string) => (/^(US|Fed)\b/.test(n) ? n : n[0].toLowerCase() + n.slice(1));
  const list = (a: string[]) => a.join(", ").replace(/, ([^,]*)$/, " and $1");
  const ratioValues = ratioF.values.filter((v): v is number => v != null);
  const ratioAvg = ratioValues.reduce((a, b) => a + b, 0) / ratioValues.length;
  const swing = outlook.sigma / outlook.goldSigma;

  // ---- eras
  const idx = (m: string | null, fallback: number) => (m == null ? fallback : m === "ATH" ? months.indexOf(h.athMonth) : months.indexOf(m));
  const eras = ERAS.map((e) => {
    const a = idx(e.from, 0), b = idx(e.to, months.length - 1);
    const end = e.to == null ? h.last : silver[b];
    return { ...e, a: months[a], b: months[b], start: silver[a], end, change: (end / silver[a] - 1) * 100 };
  });

  // ---- outlook
  const hist = months.slice(-25).map((m, i) => ({ label: monthLabel(m), v: silver.slice(-25)[i] }));
  hist[hist.length - 1] = { label: "Today", v: h.last };
  const [ly, lm] = months[months.length - 1].split("-").map(Number);
  const futureLabels = outlook.cone.map((c) => {
    const t = ly * 12 + (lm - 1) + c.m;
    return monthLabel(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`);
  });
  const h12 = outlook.history12;
  const updated = new Date(report.generatedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-page/90 backdrop-blur">
        <div className="mx-auto flex h-[52px] max-w-6xl items-center gap-5 px-4 sm:px-6">
          <a href="#top" className="flex shrink-0 items-center gap-2">
            <Logo className="size-7" />
            <span className="leading-tight">
              <span className="block text-[15px] font-semibold tracking-tight">Tummala Silver</span>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-ink-3">Silver Price Report</span>
            </span>
          </a>
          <nav aria-label="Sections" className="no-scrollbar -mr-4 flex flex-1 gap-1 overflow-x-auto pr-4 sm:justify-end">
            {NAV.map(([label, href]) => (
              <a key={href} href={href} className="shrink-0 rounded-full px-2.5 py-1.5 text-[14px] text-ink-2 hover:bg-mute-bg hover:text-ink">{label}</a>
            ))}
          </nav>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        {/* ---------- Price ---------- */}
        <section id="price" className="pt-8 sm:pt-12">
          <PriceTracker months={months} silver={silver} silverReal={silverReal} recession={recession} daily={daily}
            last={h.last} prev={h.prev} lastDate={h.lastDate} athDaily={h.athDaily} athDate={h.athDate} />
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {tiles.map((t) => (
              <div key={t.label} className="rounded-2xl border border-line bg-surface p-4">
                <dt className="text-[12px] font-medium uppercase tracking-wider text-ink-3">{t.label}</dt>
                <dd className="mt-1"><Change percent={t.v} amount={t.amount} decimals={Math.abs(t.v) >= 100 ? 0 : 1} className={`tnum text-[22px] font-semibold ${t.v >= 0 ? "text-good" : "text-bad"}`} /></dd>
              </div>
            ))}
            <div className="rounded-2xl border border-line bg-surface p-4">
              <dt className="text-[12px] font-medium uppercase tracking-wider text-ink-3">Record high</dt>
              <dd className="tnum mt-1 text-[22px] font-semibold">{price(h.athDaily)}</dd>
              <dd className="text-[12px] text-ink-2">{dayLabel(h.athDate)}</dd>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-4">
              <dt className="text-[12px] font-medium uppercase tracking-wider text-ink-3">From record</dt>
              <dd className="mt-1"><Change percent={fromAth} amount={h.last - h.athDaily} className={`tnum text-[22px] font-semibold ${fromAth >= -0.5 ? "text-good" : "text-bad"}`} /></dd>
              <dd className="text-[12px] text-ink-2">below the peak</dd>
            </div>
          </dl>
        </section>

        {/* ---------- Summary ---------- */}
        <section id="summary" className="mt-16 sm:mt-20">
          <Kicker>The short version</Kicker>
          <H2>Thirty years of silver, and what actually moves it</H2>
          <Lede>
            This report tracks the silver price since {monthLabel(h.startMonth)} and tests it against {factors.length + 1} things people say drive it.
            Each one gets a chart, a plain explanation and a verdict on whether it is helping or hurting silver today.
          </Lede>
          <ol className="mt-8 grid gap-4 md:grid-cols-2">
            <Takeaway n={1} title={`Silver is up ${multiple.toFixed(1)} times in 30 years, on a very rough road`}>
              From {price(h.start)} to {price(h.last)}, an average of {h.cagr}% a year, or {realMultiple.toFixed(1)} times after inflation. But it is{" "}
              {pct(fromAth, 0).replace("−", "")} below its {dayLabel(h.athDate)} record of {price(h.athDaily)}, and its typical monthly swing is {swing.toFixed(1)} times
              the size of gold&rsquo;s.
            </Takeaway>
            <Takeaway n={2} title="Gold sets the direction, silver exaggerates it">
              Gold has the strongest link to silver of anything tested ({signed(goldF.stats.corrAll!)}). In years gold rose, silver averaged{" "}
              {pct(goldF.stats.silverWhenUp!)}; in years gold fell, {pct(goldF.stats.silverWhenDown!)}. One ounce of gold now buys {ratioF.stats.latest.toFixed(0)} ounces
              of silver, against a 30-year average of {ratioAvg.toFixed(0)}.
            </Takeaway>
            <Takeaway n={3} title="Silver is also an industrial metal, and it shows">
              Outside the precious metals, the strongest links are with {lc(drivers[0].name)} ({signed(drivers[0].stats.corrAll!)}) and{" "}
              {lc(drivers[1].name)} ({signed(drivers[1].stats.corrAll!)}). Fear has hurt silver more often than it has helped:{" "}
              {list(fear.map((f) => `${lc(f.name)} (${signed(f.stats.corrAll!)})`))} both move slightly against it.
              {noLink.length > 1 && <> No consistent link at all: {list(noLink.map((f) => lc(f.name)))}.</>}
            </Takeaway>
            <Takeaway n={4} title={lean === "against" ? "Right now, more factors lean against silver" : lean === "for" ? "Right now, more factors lean in silver's favour" : "Right now, the picture is balanced"}>
              {head.length} of {board.length} factors are weighing on silver and {tail.length} {tail.length === 1 ? "is" : "are"} supporting it. Over the last six
              months gold {goldF.stats.change6! >= 0 ? "rose" : "fell"} {Math.abs(goldF.stats.change6!).toFixed(0)}%, the dollar {usdF.stats.change6! >= 0 ? "rose" : "fell"}{" "}
              {Math.abs(usdF.stats.change6!).toFixed(1)}% and copper {copperF.stats.change6! >= 0 ? "rose" : "fell"} {Math.abs(copperF.stats.change6!).toFixed(0)}%.
            </Takeaway>
          </ol>
        </section>

        {/* ---------- History ---------- */}
        <section id="history" className="mt-16 sm:mt-20">
          <Kicker>History</Kicker>
          <H2>The last 30 years in eight chapters</H2>
          <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface">
            {eras.map((e, i) => (
              <div key={e.title} className={`grid gap-x-6 gap-y-1 p-4 sm:grid-cols-[170px_1fr_auto] sm:items-baseline sm:p-5 ${i ? "border-t border-line" : ""}`}>
                <div className="tnum text-[13px] text-ink-2">{monthLabel(e.a)} to {e.to == null ? "today" : monthLabel(e.b)}</div>
                <div>
                  <h3 className="text-[17px] font-semibold">{e.title}</h3>
                  <p className="mt-1 text-[15px] leading-relaxed text-ink-2">{e.text}</p>
                </div>
                <div className="mt-1 flex items-baseline gap-2 sm:mt-0 sm:block sm:text-right">
                  <div><Change percent={e.change} amount={e.end - e.start} decimals={0} className={`tnum text-[19px] font-semibold ${e.change >= 0 ? "text-good" : "text-bad"}`} /></div>
                  <div className="tnum text-[13px] whitespace-nowrap text-ink-2">{price(e.start)} → {price(e.end)}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ---------- Drivers ---------- */}
        <section id="drivers" className="mt-16 sm:mt-20">
          <Kicker>Drivers</Kicker>
          <H2>Which factors have the strongest link to silver?</H2>
          <Lede>
            Each bar compares 12-month moves in a factor with 12-month moves in silver since {monthLabel(h.startMonth)}. A score of +1 would mean they always
            move together, −1 that they always move in opposite directions, and 0 that there is no pattern.
          </Lede>
          <div className="mt-6 rounded-2xl border border-line bg-surface p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-ink-2">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--neg)" }} /> Moves against silver</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--pos)" }} /> Moves with silver</span>
            </div>
            <ul>
              {ranked.map((f) => {
                const r = f.stats.corrAll!;
                const w = Math.abs(r) * 50;
                return (
                  <li key={f.id}>
                    <a href={`#f-${f.id}`} className="group grid grid-cols-[minmax(0,1fr)_84px_44px] items-center gap-3 rounded-lg px-1 py-2 hover:bg-mute-bg sm:grid-cols-[220px_1fr_150px]">
                      <span className="text-[14px] leading-snug font-medium group-hover:underline sm:truncate sm:text-[15px]">{f.name}</span>
                      <span className="relative block h-4" aria-hidden>
                        <span className="absolute inset-y-0 left-1/2 w-px bg-[var(--axis)]" />
                        <span
                          className="absolute inset-y-0.5"
                          style={r >= 0
                            ? { left: "50%", width: `${w}%`, background: "var(--pos)", borderRadius: "0 4px 4px 0" }
                            : { right: "50%", width: `${w}%`, background: "var(--neg)", borderRadius: "4px 0 0 4px" }}
                        />
                      </span>
                      <span className="tnum text-right text-[14px] sm:text-left">
                        <span className="font-semibold">{signed(r)}</span>
                        <span className="ml-2 hidden text-ink-2 sm:inline">{linkWords(r).strength}</span>
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
            <p className="mt-4 border-t border-line pt-4 text-[13px] leading-relaxed text-ink-2">
              A link is not proof of cause. Gold and platinum rise with silver mostly because the same forces move all precious metals, and the
              gold-to-silver ratio has silver in its own calculation, so its strong score is partly arithmetic. Supply and demand are reported yearly,
              so they are covered in their own chart below. Tap any row to jump to its chart.
            </p>
          </div>

          <h3 className="mt-10 font-display text-[24px] font-medium">Where each factor stands today</h3>
          <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-ink-2">
            A factor counts as supporting silver when its move over the last six months is unusually large for it and points in the direction that has
            historically gone with higher silver prices. Gold, platinum and the gold-to-silver ratio often land on the same side, because they measure
            closely related things.
          </p>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            <Board title="Supporting silver" signal="tailwind" items={tail} />
            <Board title="Weighing on silver" signal="headwind" items={head} />
            <Board title="Neutral or no reliable link" signal="neutral" items={rest} />
          </div>
        </section>

        {/* ---------- Factors ---------- */}
        <section id="factors" className="mt-16 sm:mt-20">
          <Kicker>Factors</Kicker>
          <H2>{factors.length + 1} factors, each charted against silver</H2>
          <Lede>
            Every card shows silver on top and the factor underneath on the same timeline, so you can see when they moved together. Shaded bands are US
            recessions. Drag across any chart to read both values for a given month.
          </Lede>
          <div className="mt-6">
            <Factors months={months} silver={silver} recession={recession} factors={factors} supplyDemand={supplyDemand} sdSignal={sdSignal} />
          </div>
        </section>

        {/* ---------- Outlook ---------- */}
        <section id="outlook" className="mt-16 sm:mt-20">
          <Kicker>Outlook</Kicker>
          <H2>Where could silver go from here?</H2>
          <Lede>
            Nobody can predict the silver price. What the data can show is the range of outcomes that would be normal, based on how much silver has moved
            from month to month over the last 30 years. Silver is a much jumpier metal than gold: its typical monthly swing is about {outlook.sigma.toFixed(0)}%,
            against about {outlook.goldSigma.toFixed(0)}% for gold. That is why the range below is so wide.
          </Lede>
          <div className="mt-6 rounded-2xl border border-line bg-surface p-4 sm:p-6">
            <ConeChart history={hist} cone={outlook.cone} futureLabels={futureLabels} />
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
              <h3 className="text-[17px] font-semibold">The range in numbers</h3>
              <table className="tnum mt-3 w-full text-[14px]">
                <thead>
                  <tr className="text-left text-[12px] uppercase tracking-wider text-ink-3">
                    <th className="py-2 font-medium">Horizon</th>
                    <th className="py-2 text-right font-medium">Low end</th>
                    <th className="py-2 text-right font-medium">Midpoint</th>
                    <th className="py-2 text-right font-medium">High end</th>
                  </tr>
                </thead>
                <tbody>
                  {[6, 12, 24].map((m) => {
                    const c = outlook.cone[m];
                    return (
                      <tr key={m} className="border-t border-line">
                        <th scope="row" className="py-2.5 text-left font-medium">{m} months <span className="block text-[12px] font-normal text-ink-2 sm:inline">{futureLabels[m]}</span></th>
                        <td className="py-2.5 text-right">{price(c.p10)}</td>
                        <td className="py-2.5 text-right font-semibold">{price(c.p50)}</td>
                        <td className="py-2.5 text-right">{price(c.p90)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-3 text-[13px] leading-relaxed text-ink-2">
                Low and high ends mark the range that would contain 8 out of 10 outcomes if the future behaves like the past. One time in ten silver would
                end up below the low end, and one time in ten above the high end. After two years the high end is more than double the low end.
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
              <h3 className="text-[17px] font-semibold">What history says about any 12 months</h3>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4">
                <Fact label="Silver was higher a year later" value={`${h12.shareUp}%`} sub={`of ${h12.windows} rolling 12-month periods`} />
                <Fact label="Typical year" value={pct(h12.median)} sub="median 12-month change" />
                <Fact label="Best 12 months" value={pct(h12.best)} sub="largest gain on record here" />
                <Fact label="Worst 12 months" value={pct(h12.worst)} sub="largest loss on record here" />
              </dl>
              <p className="mt-4 border-t border-line pt-4 text-[14px] leading-relaxed text-ink-2">
                <strong className="font-semibold text-ink">The current tilt:</strong>{" "}
                {lean === "against"
                  ? `with ${head.length} factors weighing on silver and ${tail.length} supporting it, conditions point toward the lower half of the range until that changes. Watch gold and the dollar: silver's strongest years came when gold was rising and the dollar was falling.`
                  : lean === "for"
                    ? `with ${tail.length} factors supporting silver and ${head.length} weighing on it, conditions point toward the upper half of the range. Watch gold and the dollar: a fall in gold or a sharp rise in the dollar has ended past rallies.`
                    : `factors supporting silver (${tail.length}) and weighing on it (${head.length}) are roughly even, so there is no strong lean either way. Watch gold and the dollar for the next signal.`}
              </p>
            </div>
          </div>
          <p className="mt-4 rounded-xl bg-mute-bg p-4 text-[13px] leading-relaxed text-ink-2">
            This is a statistical illustration, not a forecast and not investment advice. It assumes silver keeps its 30-year average drift ({(outlook.mu * 12).toFixed(1)}% a
            year) and its usual monthly swings ({outlook.sigma.toFixed(1)}%), and it knows nothing about future events. Silver in particular produces larger surprises than
            this kind of model allows: it fell by almost a third in one day in January 2026, a move the model would treat as close to impossible.
          </p>
        </section>

        {/* ---------- Sources ---------- */}
        <section id="sources" className="mt-16 sm:mt-20">
          <Kicker>Sources and method</Kicker>
          <H2>How this report is built</H2>
          <div className="mt-6 grid gap-5 text-[15px] leading-relaxed text-ink-2 md:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
              <h3 className="text-[17px] font-semibold text-ink">Data</h3>
              <ul className="mt-3 list-disc space-y-2 pl-5">
                <li><strong className="font-semibold text-ink">Silver price:</strong> from {monthLabel(report.join.futuresFrom)} onward, the monthly average of daily COMEX silver futures closes from Yahoo Finance, which is also the source of the daily and live prices. Before that, where Yahoo has no data, monthly averages from the World Bank&rsquo;s commodity price data (London price), taken from the public silver-prices dataset on DataHub. Over the {report.join.overlapMonths} months where both exist they differ by {Math.abs((report.join.meanRatio - 1) * 100).toFixed(2)}% on average and never by more than {report.join.maxGap}%, so the two are joined without any adjustment. The World Bank file rounds to the nearest 10 cents.</li>
                <li><strong className="font-semibold text-ink">Gold and platinum:</strong> gold monthly averages from the DataHub gold-prices dataset, extended with futures from Yahoo Finance; platinum futures from Yahoo Finance.</li>
                <li><strong className="font-semibold text-ink">Economic series:</strong> FRED, the Federal Reserve Bank of St. Louis database (interest rates, dollar index, CPI, money supply, industrial production, semiconductor output, the Philadelphia Fed survey, the OECD leading indicator, VIX, credit spreads, oil, copper, recession dates).</li>
                <li><strong className="font-semibold text-ink">Stocks:</strong> Yahoo Finance.</li>
                <li><strong className="font-semibold text-ink">Geopolitical risk:</strong> the index by Dario Caldara and Matteo Iacoviello.</li>
                <li><strong className="font-semibold text-ink">Supply and demand:</strong> {supplyDemand.source}, compiled by Metals Focus. No free monthly figure for solar or electronics use of silver exists, so solar appears only in these yearly numbers.</li>
              </ul>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
              <h3 className="text-[17px] font-semibold text-ink">Method</h3>
              <ul className="mt-3 list-disc space-y-2 pl-5">
                <li><strong className="font-semibold text-ink">Link to silver</strong> is the correlation between 12-month changes in the factor and 12-month percentage changes in silver, using monthly data.</li>
                <li><strong className="font-semibold text-ink">Today&rsquo;s verdict</strong> compares each factor&rsquo;s latest six-month move with its own history. Moves larger than half a standard deviation count; smaller ones are neutral. Factors with a link weaker than 0.15 get no verdict.</li>
                <li><strong className="font-semibold text-ink">The outlook</strong> projects silver&rsquo;s average monthly change and its variability forward, assuming returns follow a bell curve.</li>
                <li>Some series start later than the rest: inflation-protected bonds and inflation expectations in 2003, platinum futures in late 1997.</li>
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto max-w-6xl px-4 py-8 text-[13px] leading-relaxed text-ink-2 sm:px-6">
          <div className="mb-3 flex items-center gap-2 text-ink"><Logo className="size-5" /><span className="text-[14px] font-semibold tracking-tight">Tummala Silver</span></div>
          <p>Data last updated {updated}. Prices refresh every few minutes while markets are open; the report data refreshes each weekday.</p>
          <p className="mt-1">For information only. Nothing here is investment advice.</p>
        </div>
      </footer>
    </>
  );
}

function Kicker({ children }: { children: React.ReactNode }) {
  return <div className="text-[13px] font-semibold uppercase tracking-[0.14em] text-silver-ink">{children}</div>;
}
function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-2 max-w-3xl font-display text-[32px] leading-[1.1] font-medium tracking-tight text-balance sm:text-[42px]">{children}</h2>;
}
function Lede({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 max-w-3xl text-[17px] leading-relaxed text-ink-2">{children}</p>;
}
function Takeaway({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4 rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <span className="font-display text-[34px] leading-none font-medium text-silver">{n}</span>
      <div>
        <h3 className="text-[17px] leading-snug font-semibold">{title}</h3>
        <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{children}</p>
      </div>
    </li>
  );
}
function Fact({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div>
      <dt className="text-[12px] font-medium uppercase tracking-wider text-ink-3">{label}</dt>
      <dd className="tnum mt-0.5 text-[22px] font-semibold">{value}</dd>
      <dd className="text-[12px] text-ink-2">{sub}</dd>
    </div>
  );
}
function Board({ title, signal, items }: { title: string; signal: Signal; items: { id: string; name: string; signal: Signal }[] }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[15px] font-semibold">{title}</h4>
        <span className="tnum font-display text-[28px] leading-none font-medium">{items.length}</span>
      </div>
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {items.length === 0 && <li className="text-[14px] text-ink-2">None right now.</li>}
        {items.map((it) => (
          <li key={it.id}>
            <a href={`#f-${it.id}`} className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[13px] hover:bg-mute-bg">
              <span aria-hidden className={`text-[9px] ${signal === "tailwind" ? "text-good" : signal === "headwind" ? "text-bad" : "text-ink-3"}`}>
                {it.signal === "tailwind" ? "▲" : it.signal === "headwind" ? "▼" : it.signal === "neutral" ? "●" : "○"}
              </span>
              {it.name}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
