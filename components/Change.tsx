"use client";
import { useState, type ReactNode } from "react";
import { pct } from "@/lib/format";

/** '+$1.23' / '−$0.16' */
export const dollars = (v: number, d = 2) =>
  `${v > 0 ? "+" : v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;

type Props = {
  /** change in percent */
  percent: number;
  /** the same change in dollars per ounce */
  amount: number;
  decimals?: number;
  amountDecimals?: number;
  className?: string;
  /** shown before the number, e.g. an arrow */
  before?: ReactNode;
  /** shown after the number, e.g. "today" */
  after?: ReactNode;
};

/** A price change, shown in dollars; clicking switches it to percent and back. */
export function Change({ percent, amount, decimals = 1, amountDecimals = 2, className = "", before, after }: Props) {
  const [inDollars, setInDollars] = useState(true);
  return (
    <button
      type="button"
      onClick={() => setInDollars((v) => !v)}
      aria-pressed={inDollars}
      className={`cursor-pointer rounded-md outline-offset-2 transition-opacity hover:opacity-75 active:opacity-60 ${className}`}
    >
      {before}
      {inDollars ? dollars(amount, amountDecimals) : pct(percent, decimals)}
      {after}
      <span className="sr-only">{inDollars ? ", in dollars per ounce. Click for percent" : ". Click for dollars"}</span>
    </button>
  );
}
