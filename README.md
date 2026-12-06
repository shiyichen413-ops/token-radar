# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/shiyichen413-ops/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/shiyichen413-ops/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Launch Radar — every protocol in the sealed DefiLlama snapshot (758 protocols, fetched 2026-11-14) that records no token yet, and is not a wrapped, staked or bridged product of one that already trades, ranked by an implied token value. 198 candidates make the board, including all 40 protocols on the house watchlist. The value model is stated on the dashboard and in `lib/model.ts`: implied value = TVL × the category's own median market-cap/TVL multiple (learned from the snapshot's tokenised protocols) × a seven-day growth factor × a track-record factor for years run without a token. No score is left as one opaque number: each detail view breaks its value into the four signals that built it — TVL base, category multiple, growth, track record — with the running value after each and a signed weight showing which signal did the lifting and which cut against it. The same view charts the value across the model's whole growth range with the protocol's actual week marked, sets the applied multiple side by side against the all-category fallback (and the value each produces), and prints the risk notes the protocol's own figures raise. Farm plans are sequenced — a week-one setup sized to the protocol's own TVL tier, the category's core loop on a stated cadence, one step that answers this protocol's own signals, and a day-90 review against an exit rule — each step with costs and durations. The dashboard is a static page — search, category and chain filters, five sort orders, a lead-signal column on the board — that renders with no network.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <dir holding the kit's snapshot.json>
```

That writes `out/board.json` (the ranked board), `out/data.js` (the dashboard's data), copies `dashboard/` and `screenshots/` into `out/`, and finishes with `out/dossier.json`. To browse it: serve `out/` with any static file server and open `dashboard/index.html`.

## The model, in one paragraph

Eligibility comes first: no token recorded (CoinGecko id and ticker both null) and not somebody else's token in a wrapper — bridge, canonical bridge, liquid staking, liquid restaking, restaked BTC and CEX categories are out, as are versioned names, names carrying the whole words wrapped / staked / staking, and exchange-prefixed names. That is the house watchlist's filter applied at every TVL, not only above its $50M floor. Then the value: the snapshot's own tokenised protocols reveal what the market pays per TVL dollar in each line of business, and the board prices a pre-token protocol the same way, adjusted for its own seven-day growth and for how long it has run without issuing. An implied value is this radar's claim about a token that may never exist — the dashboard says so, in those words.

## What the second version adds

The first version published the product of the four factors and the formula beside it. This version publishes the factors themselves, per protocol: `lib/model.ts` now attaches to every scored row a `signals` array (each signal's input in words, its factor, the running value after it, and its signed weight — its share of the model's total log-adjustment away from raw TVL) and a `risk_notes` array (fixed rules over the row's own figures: a TVL base under $5M, a week down 20% or more, a fallback multiple standing in for a missing category median, a category price at or above 5× or at or below 0.2×, under a year or over five years tracked, a single chain). Rows also carry their standing inside their own category — rank among the category's candidates and the category's median candidate TVL — and the value the all-category fallback multiple would have produced, so the detail view can compare the applied price against the yardstick instead of merely asserting it. The farm plans were rewritten from per-category tip lists into sequences: setup in week one with a stake band scaled to the protocol's TVL tier, the category loop on a stated cadence, a step driven by the protocol's own signals (a falling week stages the entry in two tranches; a four-year track record sends the farmer on record; three or more chains ask for a second chain), and a day-90 review with the exit rule stated in advance.

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
