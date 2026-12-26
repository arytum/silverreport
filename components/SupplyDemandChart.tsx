"use client";
import { useState } from "react";
import type { SupplyDemandRow } from "@/lib/data";
import { niceTicks } from "@/lib/chart";
import { num, price } from "@/lib/format";
import { useWidth } from "./useWidth";

const GUTTER = 48;

export function SupplyDemandChart({ rows }: { rows: SupplyDemandRow[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const plotW = Math.max(0, width - GUTTER);
  const band = plotW / rows.length;
  const barW = Math.min(44, Math.max(4, band - 8));
  const cx = (i: number) => band * (i + 0.5);
  const i = hover ?? rows.length - 1;

  // top panel: silver yearly average (line); bottom panel: industrial demand (bars, solar part solid)
  const H1 = 110, H2 = 170, T = 8, B = 22;
  const gMax = Math.max(...rows.map((r) => r.silver)) * 1.08;
  const gTicks = niceTicks(0, gMax, 2);
  const gy = (v: number) => T + (H1 - T - 6) * (1 - v / gMax);
  const tMax = Math.max(...rows.map((r) => r.industrial)) * 1.1;
  const tTicks = niceTicks(0, tMax, 3);
  const base = H1 + H2 - B;
  const ty = (v: number) => base - (H2 - B - T) * (v / tMax);
  const every = band < 30 ? 2 : 1;

  function move(e: React.PointerEvent<SVGRectElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(rows.length - 1, Math.floor(((e.clientX - rect.left) / rect.width) * rows.length))));
  }
  const r = rows[i];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
        <span className="text-ink-2">{r.year}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-silver" /><span className="text-ink-2">Silver, yearly average</span> <span className="tnum font-semibold">{price(r.silver)}</span></span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-factor" /><span className="text-ink-2">Solar</span> <span className="tnum font-semibold">{num(r.solar)} Moz</span></span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-factor opacity-40" /><span className="text-ink-2">Other industrial</span> <span className="tnum font-semibold">{num(r.industrial - r.solar)} Moz</span></span>
        <span className="text-ink-2">{r.balance < 0 ? "Shortfall" : "Surplus"} <span className="tnum font-semibold text-ink">{num(Math.abs(r.balance))} Moz</span></span>
      </div>
      <div ref={ref} style={{ height: H1 + H2 }} className="w-full select-none">
        {plotW > 0 && (
          <svg width={width} height={H1 + H2} role="img" aria-label="Industrial demand for silver per year, split into solar and other uses, with the average silver price for each year" className="block">
            {gTicks.filter((t) => t > 0).map((t) => (
              <g key={`g${t}`}>
                <line x1={0} x2={plotW} y1={gy(t)} y2={gy(t)} stroke="var(--grid)" />
                <text x={plotW + 6} y={gy(t) + 3.5} fontSize={11} fill="var(--ink-3)" className="tnum">${t}</text>
              </g>
            ))}
            <path d={rows.map((row, k) => `${k ? "L" : "M"}${cx(k).toFixed(1)},${gy(row.silver).toFixed(1)}`).join("")} fill="none" stroke="var(--silver)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {tTicks.filter((t) => t > 0).map((t) => (
              <g key={`t${t}`}>
                <line x1={0} x2={plotW} y1={ty(t)} y2={ty(t)} stroke="var(--grid)" />
                <text x={plotW + 6} y={ty(t) + 3.5} fontSize={11} fill="var(--ink-3)" className="tnum">{num(t)}</text>
              </g>
            ))}
            {rows.map((row, k) => {
              const h = base - ty(row.industrial);
              const hs = base - ty(row.solar);
              const x = cx(k) - barW / 2;
              const rad = Math.min(4, barW / 2, h);
              const top = base - h;
              const split = base - hs - 2; // 2px gap between the two parts
              return (
                <g key={row.year} opacity={hover == null || hover === k ? 1 : 0.45}>
                  <path
                    d={`M${x},${split}V${top + rad}Q${x},${top} ${x + rad},${top}H${x + barW - rad}Q${x + barW},${top} ${x + barW},${top + rad}V${split}Z`}
                    fill="var(--factor)" opacity={0.4}
                  />
                  <rect x={x} y={base - hs} width={barW} height={hs} fill="var(--factor)" />
                </g>
              );
            })}
            <line x1={0} x2={plotW} y1={base} y2={base} stroke="var(--axis)" />
            {rows.map((row, k) => (k % every === (rows.length - 1) % every ? (
              <text key={row.year} x={cx(k)} y={H1 + H2 - 6} fontSize={11} fill="var(--ink-3)" textAnchor="middle" className="tnum">{band < 44 ? `’${String(row.year).slice(2)}` : row.year}</text>
            ) : null))}
            {hover != null && (
              <>
                <line x1={cx(hover)} x2={cx(hover)} y1={T} y2={H1} stroke="var(--ink-3)" />
                <circle cx={cx(hover)} cy={gy(rows[hover].silver)} r={4.5} fill="var(--silver)" stroke="var(--surface)" strokeWidth={2} />
              </>
            )}
            <rect x={0} y={0} width={plotW} height={H1 + H2} fill="transparent" style={{ touchAction: "pan-y", cursor: "crosshair" }}
              onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)} onPointerCancel={() => setHover(null)} />
          </svg>
        )}
      </div>
      <p className="mt-1 text-[12px] text-ink-3">Bars show industrial demand in million troy ounces (Moz) per year.</p>
    </div>
  );
}
