import raw from "@/data/report.json";

export type Signal = "tailwind" | "headwind" | "neutral" | "mixed";

export type Factor = {
  id: string;
  name: string;
  series: string;
  category: string;
  unit: string;
  change: "pct" | "diff";
  decimals: number;
  source: string;
  theory: "inverse" | "direct" | "mixed";
  why: string;
  values: (number | null)[];
  stats: {
    corrAll: number | null;
    corr10: number | null;
    silverWhenUp: number | null;
    silverWhenDown: number | null;
    monthsUp: number;
    monthsDown: number;
    latest: number;
    latestMonth: string;
    change6: number | null;
    change12: number | null;
    z: number | null;
    signal: Signal;
    since: string;
  };
};

/** Annual Silver Institute figures, million troy ounces; balance = supply minus demand. */
export type SupplyDemandRow = { year: number; supply: number; demand: number; industrial: number; solar: number; balance: number; silver: number };

export type ConeRow = { m: number; p10: number; p25: number; p50: number; p75: number; p90: number };

export type Report = {
  generatedAt: string;
  months: string[];
  silver: number[];
  silverReal: number[];
  recession: number[];
  daily: [string, number][];
  headline: {
    last: number; lastDate: string; prev: number; start: number; startMonth: string; cagr: number;
    athMonthly: number; athMonth: string; athDaily: number; athDate: string; realStart: number;
  };
  factors: Factor[];
  join: { futuresFrom: string; overlapMonths: number; meanRatio: number; maxGap: number };
  supplyDemand: { rows: SupplyDemandRow[]; source: string };
  outlook: {
    mu: number; sigma: number; goldSigma: number; last: number; cone: ConeRow[];
    history12: { windows: number; shareUp: number; median: number; worst: number; best: number; p10: number; p90: number };
  };
};

export const report = raw as unknown as Report;

export const CATEGORIES = [
  "Gold & precious metals",
  "Industrial demand",
  "Rates & the Fed",
  "Dollar & money",
  "Inflation",
  "Fear & markets",
  "Supply & demand",
] as const;
