# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/shiyichen413-ops/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/shiyichen413-ops/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Launch Radar — every protocol in the sealed DefiLlama snapshot (758 protocols, fetched 2026-11-14) that records no token yet, and is not a wrapped, staked or bridged product of one that already trades, ranked by an implied token value. 198 candidates make the board, including all 40 protocols on the house watchlist. The value model is stated on the dashboard and in `lib/model.ts`: implied value = TVL × the category's own median market-cap/TVL multiple (learned from the snapshot's tokenised protocols) × a seven-day growth factor × a track-record factor for years run without a token. Each protocol gets a detail view with the full arithmetic and a concrete farm plan with costs and durations. The dashboard is a static page — search, category and chain filters, five sort orders — that renders with no network.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <dir holding the kit's snapshot.json>
```

That writes `out/board.json` (the ranked board), `out/data.js` (the dashboard's data), copies `dashboard/` and `screenshots/` into `out/`, and finishes with `out/dossier.json`. To browse it: serve `out/` with any static file server and open `dashboard/index.html`.

## The model, in one paragraph

Eligibility comes first: no token recorded (CoinGecko id and ticker both null) and not somebody else's token in a wrapper — bridge, canonical bridge, liquid staking, liquid restaking, restaked BTC and CEX categories are out, as are versioned names, names carrying the whole words wrapped / staked / staking, and exchange-prefixed names. That is the house watchlist's filter applied at every TVL, not only above its $50M floor. Then the value: the snapshot's own tokenised protocols reveal what the market pays per TVL dollar in each line of business, and the board prices a pre-token protocol the same way, adjusted for its own seven-day growth and for how long it has run without issuing. An implied value is this radar's claim about a token that may never exist — the dashboard says so, in those words.

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
