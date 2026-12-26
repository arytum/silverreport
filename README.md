# Tummala Silver

A live silver price tracker and a plain-English report on what has driven silver over the last 30 years. Deployed at [silver.tummala.net](https://silver.tummala.net). A sibling of [Tummala Gold](https://gold.tummala.net).

- Live price and a 1D to 30Y price chart, with an inflation-adjusted view on the long ranges
- 20 factors (gold and the gold-to-silver ratio, industrial demand, rates, dollar, inflation, fear and markets), each charted against silver with its historical link and a verdict for today, plus a yearly supply and demand card
- A statistical outlook: the range of prices that would be normal over the next 24 months

## Develop

```bash
npm install
npm run dev
```

## Data

`npm run data` rebuilds `data/report.json` from FRED, Yahoo Finance, the DataHub silver-prices and gold-prices datasets and the Caldara-Iacoviello geopolitical risk index. No API keys are needed. A GitHub Action (`.github/workflows/refresh-data.yml`) runs it every weekday and commits the result, which triggers a new Vercel deploy.

### The 30-year silver series

Yahoo's silver futures (`SI=F`) only start on 30 August 2000, so the monthly series is joined from two sources:

- **September 2000 onward:** the monthly average of daily `SI=F` closes.
- **Before September 2000:** the World Bank "Pink Sheet" monthly average silver price (London price), from the [DataHub silver-prices dataset](https://github.com/datasets/silver-prices). That file rounds prices to the nearest 10 cents.

No rescaling is applied at the join. Over the months where both series exist they agree to within 0.1% on average, and the build fails if that gap ever exceeds 2%. The measured figures are stored in `report.json` under `join` and shown on the site.

### Supply and demand

Annual supply, demand, industrial demand, solar demand and market balance are from the "Silver Supply and Demand" table in the Silver Institute's World Silver Survey 2026 (compiled by Metals Focus). They are updated by hand in `scripts/build-data.mjs` once a year.

The live price comes from `/api/spot`, which is cached for five minutes.

Nothing in this project is investment advice.
