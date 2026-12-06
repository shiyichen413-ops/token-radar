// Token Launch Radar — the value model.
//
// Everything on the board is derived from the sealed DefiLlama snapshot and
// nothing else: no hardcoded names, no outside prices. The model has four
// parts, each printed on the dashboard's method page.
//
// 1. Eligibility. A protocol is a radar candidate when the snapshot records
//    no token for it (gecko_id and symbol both null) and it is not a wrapped,
//    staked or bridged product of a token that already trades: the category
//    is not Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking,
//    Restaked BTC or CEX, the name carries no whole word wrapped / staked /
//    staking, does not end in a version marker and does not begin with an
//    exchange's name. This is the house watchlist's own filter, applied at
//    every TVL instead of only above the $50M floor.
// 2. Category multiple. Protocols whose token already trades reveal what the
//    market pays per dollar of TVL: ratio = mcap / TVL. The board uses the
//    median ratio of each category (at least 4 tokenised samples, else the
//    all-category median), clamped to [0.05, 20].
// 3. Growth factor. A protocol growing into its TVL is worth more than one
//    shrinking out of it: factor = 1 + clamp(change_7d, -60, +150) / 200, so
//    +100% in a week multiplies value by 1.5 and -60% by 0.7. No reported
//    change counts as neutral.
// 4. Track-record factor. Years tracked by DefiLlama with no token yet:
//    factor = 0.85 + 0.075 per year, capped at six years (0.85 to 1.30). A
//    protocol that has run for years without issuing has a proven product
//    under the token that may come; a two-week-old one is mostly hope.
// 5. Signal breakdown. The product above is not left as one opaque number:
//    every scored row carries the four signals in the order they are applied
//    (TVL base, category multiple, growth, track record), the running value
//    after each one, and a weight for each adjustment — its share of the
//    model's total log-adjustment, signed, so a reader can see at a glance
//    whether the multiple, the week's growth or the years are doing the
//    lifting, and which signal is cutting against the rest.
// 6. Risk notes. Each row also carries the flags its own figures raise —
//    a thin TVL base, a falling week, a fallback multiple standing in for a
//    missing category median, a rich or threadbare category price, a very
//    short or very long wait for a token, a single-chain life. The notes are
//    rules over the same snapshot fields, printed next to the value they
//    qualify, never instead of it.
//
// implied_value_usd = round(TVL x multiple x growth factor x track factor).

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

/** One line of the signal breakdown: what went in, what it did to the value. */
export interface Signal {
  key: 'base' | 'multiple' | 'growth' | 'track';
  label: string;
  /** The input, in words: "$12.4M of TVL", "TVL +23.0% in 7 days". */
  detail: string;
  /** The multiplier this signal applies (for the base, the TVL itself). */
  factor: number;
  /** The running implied value after this signal is applied, whole dollars. */
  running_usd: number;
  /**
   * Share of the model's total log-adjustment, signed percent: positive when
   * the signal lifts the value above the raw TVL, negative when it cuts it.
   * Null for the TVL base, which is the thing being adjusted, not an adjustment.
   */
  weight_pct: number | null;
}

export interface ScoredRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  years_listed: number;
  multiple: number;
  growth_factor: number;
  track_factor: number;
  implied_value_usd: number;
  /** The four signals behind the value, in the order the model applies them. */
  signals: Signal[];
  /** The risk flags this protocol's own figures raise, most pointed first. */
  risk_notes: string[];
  /** Whether the applied multiple is the category's own median or the fallback. */
  multiple_source: 'category' | 'fallback';
  /** The all-category fallback multiple, for the comparison view. */
  fallback_multiple: number;
  /** What the same protocol would be worth priced on the fallback multiple. */
  value_at_fallback_usd: number;
  /** Rank inside its own category, and the field it was ranked against. */
  category_rank: number;
  category_peers: number;
  /** Median TVL of the category's candidates, the size yardstick. */
  category_median_tvl_usd: number;
  on_watchlist: boolean;
  farm_steps: string[];
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot is missing its protocols or watchlist');
  }
  return raw;
}

const PRODUCT_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const PRODUCT_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** True when the snapshot records no token for the protocol. */
export function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/** True when the protocol is a wrapped, staked or bridged product of a token that already trades. */
export function isProductOfListedToken(p: Protocol): boolean {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return true;
  if (VERSION_SUFFIX.test(p.name)) return true;
  if (PRODUCT_WORD.test(p.name)) return true;
  return EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x));
}

/** A radar candidate: no token recorded, and not somebody else's token in a wrapper. */
export function isCandidate(p: Protocol): boolean {
  return recordsNoToken(p) && !isProductOfListedToken(p);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export interface MultipleTable {
  byCategory: Map<string, { multiple: number; samples: number }>;
  fallback: number;
  samples: number;
}

/** What the market pays per TVL dollar, learned from the snapshot's own tokenised protocols. */
export function categoryMultiples(snapshot: Snapshot): MultipleTable {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio <= 0) continue;
    all.push(ratio);
    const key = p.category ?? 'Uncategorised';
    const bucket = ratios.get(key) ?? [];
    bucket.push(ratio);
    ratios.set(key, bucket);
  }
  const fallback = all.length > 0 ? median(all) : 1;
  const byCategory = new Map<string, { multiple: number; samples: number }>();
  for (const [key, bucket] of ratios) {
    if (bucket.length >= 4) {
      byCategory.set(key, { multiple: clamp(median(bucket), 0.05, 20), samples: bucket.length });
    }
  }
  return { byCategory, fallback: clamp(fallback, 0.05, 20), samples: all.length };
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

const DAY_MS = 86_400_000;

export function yearsListed(p: Protocol, asOf: string): number {
  if (p.listed_at === null) return 1;
  const start = Date.parse(`${p.listed_at}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 1;
  return (end - start) / (365.25 * DAY_MS);
}

function pct1(v: number): string {
  const r = Math.round(v * 10) / 10;
  return `${r >= 0 ? '+' : ''}${r}%`;
}

/**
 * The four signals behind one score, in application order. The weight of each
 * adjustment is its signed share of the total log-adjustment: log(factor)
 * over the sum of |log(factor)| across the three adjustments, as a percent.
 * A signal at +60 did three-fifths of the model's lifting; one at -25 cut
 * against the other two. The weights sum to between -100 and +100 by design —
 * what they measure is direction and dominance, not a probability.
 */
export function signalBreakdown(
  p: Protocol,
  entry: { multiple: number; samples: number } | undefined,
  multiple: number,
  growth_factor: number,
  track_factor: number,
  years: number,
): Signal[] {
  const adjustments = [multiple, growth_factor, track_factor];
  const logTotal = adjustments.reduce((s, f) => s + Math.abs(Math.log(f)), 0);
  const weight = (f: number): number => (logTotal > 0 ? Math.round((1000 * Math.log(f)) / logTotal) / 10 : 0);
  const afterMultiple = p.tvl_usd * multiple;
  const afterGrowth = afterMultiple * growth_factor;
  const catName = p.category ?? 'Uncategorised';
  const yearsText = `${Math.round(years * 10) / 10} years tracked, no token yet`;
  return [
    {
      key: 'base',
      label: 'TVL base',
      detail: `${money(p.tvl_usd)} of TVL on ${chainList(p)}`,
      factor: p.tvl_usd,
      running_usd: Math.round(p.tvl_usd),
      weight_pct: null,
    },
    {
      key: 'multiple',
      label: 'Category multiple',
      detail: entry
        ? `median mcap/TVL of ${entry.samples} tokenised ${catName} protocols`
        : `no ${catName} median from four or more tokenised peers — the all-category fallback stands in`,
      factor: Math.round(multiple * 1000) / 1000,
      running_usd: Math.round(afterMultiple),
      weight_pct: weight(multiple),
    },
    {
      key: 'growth',
      label: 'Growth',
      detail:
        p.change_7d === null
          ? 'no seven-day change reported — scored as neutral'
          : `TVL moved ${pct1(p.change_7d)} in the seven days to the snapshot`,
      factor: Math.round(growth_factor * 1000) / 1000,
      running_usd: Math.round(afterGrowth),
      weight_pct: weight(growth_factor),
    },
    {
      key: 'track',
      label: 'Track record',
      detail: yearsText,
      factor: Math.round(track_factor * 1000) / 1000,
      running_usd: Math.round(afterGrowth * track_factor),
      weight_pct: weight(track_factor),
    },
  ];
}

/**
 * The lead signal of a scored row: the adjustment with the largest absolute
 * weight, the one that did most of the model's lifting or cutting. The board
 * prints it beside the rank so a reader can tell at a glance whether a row
 * sits where it sits because of its category's price, its own week's growth
 * or its years on the record. Returns null when the row carries no weighted
 * adjustment at all — every factor at exactly 1 — in which case the implied
 * value is the raw TVL and there is nothing to name.
 */
export function leadSignal(row: ScoredRow): Signal | null {
  let best: Signal | null = null;
  for (const s of row.signals) {
    if (s.weight_pct === null) continue;
    if (best === null || Math.abs(s.weight_pct) > Math.abs(best.weight_pct ?? 0)) best = s;
  }
  return best;
}

/**
 * One line of operator-facing summary for a scored row: rank, name, implied
 * value, the lead signal with its factor, and how many risk notes fired.
 * The entry program prints the top of the board in this form so a human
 * running it can see the shape of the result without opening the dashboard.
 */
export function summaryLine(row: ScoredRow & { rank: number }): string {
  const lead = leadSignal(row);
  const leadText =
    lead === null ? 'no signal dominates — the value is the raw TVL' : `lead signal ${lead.key} at ${lead.factor}× (${lead.weight_pct}% of the adjustment)`;
  const riskText = row.risk_notes.length === 0 ? 'no risk notes' : `${row.risk_notes.length} risk note${row.risk_notes.length === 1 ? '' : 's'}`;
  return `#${row.rank} ${row.name}: ${money(row.implied_value_usd)} implied — ${leadText}; ${riskText}`;
}

/**
 * The risk flags one protocol's own figures raise. Rules over the snapshot
 * fields only, ordered most pointed first, capped at four so the section
 * stays a warning label and not an essay. An empty list is a real outcome:
 * it means none of the flags fired, not that the protocol is safe.
 */
export function riskNotes(p: Protocol, multiple: number, hasCategoryMedian: boolean, years: number): string[] {
  const notes: string[] = [];
  if (p.tvl_usd < 5_000_000) {
    notes.push(
      `Thin base: TVL is ${money(p.tvl_usd)}, so one large holder leaving moves the TVL — and this implied value moves with it, dollar for dollar.`,
    );
  }
  if (p.change_7d !== null && p.change_7d <= -20) {
    notes.push(
      `Falling week: TVL dropped ${Math.abs(Math.round(p.change_7d * 10) / 10)}% in seven days. The growth factor already cuts the value for it; a slide that continues makes even the cut value stale.`,
    );
  }
  if (p.change_7d === null) {
    notes.push(
      'No seven-day change is reported, so growth is scored as neutral — the one assumption on this page that flatters a protocol which is quietly shrinking.',
    );
  }
  if (!hasCategoryMedian) {
    notes.push(
      `Fallback pricing: too few tokenised ${p.category ?? 'peers'} protocols trade to form a category median, so the multiple is the all-category figure — the least precise input in this row.`,
    );
  }
  if (multiple >= 5) {
    notes.push(
      `Rich category price: at ${Math.round(multiple * 100) / 100}× TVL, most of this implied value is other protocols' market pricing, and it deflates fast if the category cools.`,
    );
  }
  if (multiple <= 0.2) {
    notes.push(
      `Cheap category price: at ${Math.round(multiple * 100) / 100}× TVL the market pays little per TVL dollar in this line of business, so even genuine TVL prices small here.`,
    );
  }
  if (years < 1) {
    notes.push(
      'Under a year old on DefiLlama: there is almost no history to judge, and the track-record factor sits near its floor for exactly that reason.',
    );
  }
  if (years >= 5) {
    notes.push(
      'Five or more years without a token cuts both ways — a proven product, and a team that has repeatedly chosen not to issue. A launch is a decision, not a schedule.',
    );
  }
  if (p.chains.length <= 1) {
    notes.push(
      'Single-chain life: any future token or points programme would most likely be confined to that one chain\u2019s users and contracts.',
    );
  }
  return notes.slice(0, 4);
}

/** Score one candidate protocol with the four-part model. */
export function scoreProtocol(
  p: Protocol,
  table: MultipleTable,
  asOf: string,
): Omit<ScoredRow, 'farm_steps' | 'on_watchlist' | 'category_rank' | 'category_peers' | 'category_median_tvl_usd'> {
  const entry = table.byCategory.get(p.category ?? 'Uncategorised');
  const multiple = entry ? entry.multiple : table.fallback;
  const change = p.change_7d === null ? 0 : clamp(p.change_7d, -60, 150);
  const growth_factor = 1 + change / 200;
  const years = yearsListed(p, asOf);
  const track_factor = 0.85 + 0.075 * Math.min(years, 6);
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growth_factor * track_factor));
  return {
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    listed_at: p.listed_at,
    years_listed: Math.round(years * 10) / 10,
    multiple: Math.round(multiple * 1000) / 1000,
    growth_factor: Math.round(growth_factor * 1000) / 1000,
    track_factor: Math.round(track_factor * 1000) / 1000,
    implied_value_usd: implied,
    signals: signalBreakdown(p, entry, multiple, growth_factor, track_factor, years),
    risk_notes: riskNotes(p, multiple, entry !== undefined, years),
    multiple_source: entry ? 'category' : 'fallback',
    fallback_multiple: Math.round(table.fallback * 1000) / 1000,
    value_at_fallback_usd: Math.max(1, Math.round(p.tvl_usd * table.fallback * growth_factor * track_factor)),
  };
}

// ---- Farm plans -------------------------------------------------------------
// A plan is a sequence, not a pile of tips: week one sets up and makes the
// first real move, the category steps run the protocol's own core loop on a
// stated cadence, one step reacts to what this protocol's signals actually
// say (a falling week stages the entry, a long track record sends the farmer
// on record, many chains ask for a second one), and day 90 closes with a
// review against an exit rule set in advance. Sizes come from the protocol's
// own TVL tier, because a sensible stake on a $2B protocol is a silly one on
// a $3M protocol. Every step names an action, a rough cost and a cadence or
// duration, because a plan a reader cannot price is a slogan.

function money(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(0)}K`;
  return `$${n}`;
}

function chainList(p: Protocol): string {
  if (p.chains.length === 0) return 'its main chain';
  if (p.chains.length === 1) return p.chains[0]!;
  return `${p.chains.slice(0, 3).join(', ')}${p.chains.length > 3 ? ` and ${p.chains.length - 3} more chains` : ''}`;
}

/** The stake bands a plan quotes, scaled to the protocol's own size. */
function stakeBand(p: Protocol): { stake: string; small: string } {
  if (p.tvl_usd >= 100_000_000) return { stake: '$500', small: '$200' };
  if (p.tvl_usd >= 10_000_000) return { stake: '$300–$500', small: '$150' };
  return { stake: '$150–$300', small: '$75' };
}

type StepFn = (p: Protocol) => string[];

const SETUP_STEP: StepFn = (p) => [
  `Week 1 — set up and make the first move: create a dedicated wallet for ${p.name}, fund it with about ${stakeBand(p).stake} on ${chainList(p)}, and complete the first real deposit or trade the same day. A separate wallet keeps the farm attributable; from this day forward keep a dated log of every action, because if a snapshot-based drop ever comes, the log is how the wallet's history gets proven in an afternoon instead of reconstructed in a panic.`,
];

/** The step that answers this protocol's own signals rather than its category. */
function signalStep(p: Protocol, asOf: string): string {
  if (p.change_7d !== null && p.change_7d <= -15) {
    return `Weeks 2–4 — stage the entry: ${p.name}'s TVL fell ${Math.abs(Math.round(p.change_7d * 10) / 10)}% in the seven days before the snapshot, so split the position into two tranches a fortnight apart instead of entering at once; if the slide continues, the second tranche never happens and the whole farm costs half.`;
  }
  const years = yearsListed(p, asOf);
  if (years >= 4) {
    return `Months 2–3 — go on record: ${p.name} has run ${Math.round(years * 10) / 10} years without a token, so it has a community and usually a governance forum or feedback channel; one thoughtful post or vote there costs about an hour, and it is the kind of history that cannot be bought in the final week before a snapshot.`;
  }
  if (p.chains.length >= 3) {
    return `Month 2 — show up on a second chain: ${p.name} runs on ${p.chains.length} chains, so repeat the core activity on one more of them with a small amount; a multi-chain programme, if one comes, can only reward wallets it can actually see on more than one network.`;
  }
  return `Month 2 — deepen, don't widen: add a second, smaller series of transactions inside ${p.name} itself — a different pool, market or feature than the first month's — because depth in one protocol is what its own programme can see, while one click in each of ten protocols is visible to none of them.`;
}

const REVIEW_STEP: StepFn = (p) => [
  `Day 90 — review against an exit rule: reread the dated log and the position's actual profit or loss, and keep farming ${p.name} only if you would still choose the position on its own merits today. If a token or points programme has been announced by then, follow its stated rules from that day forward — not this plan, and not a rumour thread.`,
];

const CATEGORY_STEPS: Record<string, StepFn> = {
  Dexs: (p) => [
    `Weeks 1–2 — take a side: provide liquidity to ${p.name}'s deepest stable or blue-chip pool on ${chainList(p)}, splitting the stake evenly across both assets; entry fees run $1–$5 on an L2, and impermanent loss — not gas — is the cost to watch from here.`,
    `Weeks 2–8 — trade like a user, not a bot: swap $25–$100 through ${p.name} two or three times a week, varying the pairs and the hour of day; six to eight weeks of ordinary-looking flow costs under about $20 in fees on cheap chains.`,
    `Day 60 — judge the LP on evidence: if the position has bled more than 10% against simply holding the two assets, withdraw and keep only the swap history; a farm that loses money on purpose has become a subscription, not a strategy.`,
  ],
  Lending: (p) => [
    `Week 1 — lend first, borrow second: deposit about ${stakeBand(p).stake} of a blue-chip asset as collateral on ${p.name} via ${chainList(p)} and leave it a full week before borrowing anything; the deposit costs under $1 on an L2, $5–$15 on mainnet.`,
    `Weeks 2–6 — run one careful borrow cycle: borrow no more than 30% of the collateral's value, hold the borrowed asset a few days, then repay in full; repeat the cycle in a second month so the history spans time, at under $2 of interest per cycle.`,
    `Every week — guard the health factor: keep it comfortably above 1.5 and top up collateral before ever adding risk; a single liquidation costs more than this entire farm could plausibly earn back.`,
  ],
  Derivatives: (p) => [
    `Week 1 — learn the room cheaply: open a first perpetual or options position on ${p.name} (${chainList(p)}) under $100 of notional; one evening of small trades teaches the interface at a tuition you can afford to lose.`,
    `Weeks 2–7 — build a trading record: trade modest size two or three days a week and close flat at least once a week; a few hundred dollars of daily volume is plenty, and the realistic fee bill across the whole farm is $10–$30.`,
    `Throughout — cap the downside in writing: total losses stop at the ${stakeBand(p).stake} stake. Leveraged products can take the whole deposit, so treat the stake as the price of the farm and never top it up chasing a points target.`,
  ],
  'Risk Curators': (p) => [
    `Week 1 — choose one vault you understand: deposit about ${stakeBand(p).stake} of the base asset into a ${p.name} curated vault on ${chainList(p)} whose underlying markets you could explain in one sentence; the deposit itself costs under $2 on most chains.`,
    `Months 2–3 — allocate twice, not once: add a second deposit of about ${stakeBand(p).small} into a different ${p.name} vault in a later month, so the wallet shows allocation decisions across strategies and across time, not one lucky deposit.`,
    `Day 90 — read the curator before renewing: fifteen minutes with the risk notes for your vaults, and withdraw promptly if the underlying markets have changed character since you entered; patience is the product here, but it is not blindness.`,
  ],
  'Onchain Capital Allocator': (p) => [
    `Week 1 — enter at a recorded date: deposit about ${stakeBand(p).stake} into ${p.name}'s main allocation product on ${chainList(p)} and note the entry date; allocator programmes, when they exist, weigh holding period alongside size.`,
    `Weeks 5–6 — grow the average, not the spike: add a second deposit of roughly half the first, so the wallet's average balance climbs across the quarter instead of arriving in one snapshot-sized lump.`,
    `Day 90 — know what you own: twenty minutes in ${p.name}'s allocation reports, enough to say where the capital actually goes; if the strategy is something you would not hold directly, exit and farm elsewhere.`,
  ],
  RWA: (p) => [
    `Week 1 — clear the gate first: complete ${p.name}'s onboarding or KYC if the product requires it — about 20 minutes with a passport or ID — because a real-world-asset platform can only ever reward wallets that are allowed to hold the asset.`,
    `Week 2 — buy the flagship, sized to its minimum: a first purchase of about ${stakeBand(p).stake} into ${p.name}'s main real-world asset on ${chainList(p)}; check the stated minimum before funding, since some RWA products set $1,000+ floors that change the maths of the farm.`,
    `Across two periods — stay for the reporting: hold through at least two full yield or reporting periods, usually two to six months, and add one smaller follow-on transaction of about ${stakeBand(p).small} in the second period; RWA activity is measured in quarters, and early exits often forfeit the accrual that makes the wallet visible.`,
  ],
  Yield: (p) => [
    `Week 1 — take the main vault: deposit about ${stakeBand(p).stake} of a stablecoin or blue-chip asset into ${p.name}'s primary vault on ${chainList(p)}; under $2 of fees on most chains, and the position earns the vault's ordinary yield from day one.`,
    `Monthly — tend it visibly: claim or compound the yield at least twice during the hold, a few cents of fees each time, so the wallet reads as an owner who tends the position rather than a deposit everyone forgot.`,
    `Month 2 — add a second vault: if ${p.name} runs more than one vault, place about ${stakeBand(p).small} in a different one; breadth across a protocol's own products is cheap evidence of a genuine user, and a balance present at several monthly checkpoints outweighs a larger one that stayed a week.`,
  ],
  'Yield Aggregator': (p) => [
    `Week 1 — pick a vault you can explain: deposit about ${stakeBand(p).stake} into one of ${p.name}'s auto-compounding vaults on ${chainList(p)} whose underlying pool you understand; entry fees at this size are a few dollars at most, and the growing share balance becomes its own record of time in the protocol.`,
    `Month 2 — open the second strategy: add about ${stakeBand(p).small} in a different asset's vault, so the wallet interacts with more than one of ${p.name}'s strategies across the quarter.`,
    `Late in the quarter — use both directions: withdraw about a quarter of the first position and redeposit it a week later; a wallet that has entered and exited reads as a customer, not a squat.`,
  ],
  CDP: (p) => [
    `Week 1 — open small and boring: a vault or trove on ${p.name} (${chainList(p)}) with about ${stakeBand(p).stake} of collateral, minting no more than 25–30% of its value in the protocol's stablecoin; the open costs a few dollars of gas on most chains.`,
    `Weeks 2–8 — work the whole loop: hold the minted stablecoin inside the same ecosystem — keep it, or deposit it in a partner pool — rather than selling it on day one, so the wallet shows the full CDP circuit the product is built around; check the collateral ratio weekly, five minutes, and top up before it drifts toward the liquidation line.`,
    `Month 2 — operate, don't park: repay a slice of the debt and redraw it once, in a different month from the open; two borrowing events make the position look run rather than parked, and the redraw costs only its interest.`,
  ],
  'Basis Trading': (p) => [
    `Before any deposit — read the hedge: twenty minutes on how ${p.name} hedges its basis book on ${chainList(p)}; in this category the risk lives in the hedge leg, so the reading is the first real cost of the farm.`,
    `Week 1 — enter for one full cycle: deposit about ${stakeBand(p).stake} and commit to holding at least one funding cycle, typically a quarter, because basis returns — and any points attached to them — are tallied over periods, not days.`,
    `Monthly — check the funding line against a rule: track the reported funding PnL and leave if the hedge leg is changed, or if the yield falls below cash two months running; the rule is set now, while nothing is at stake.`,
  ],
  Chain: (p) => [
    `Week 1 — move in, don't visit: bridge about ${stakeBand(p).small} of ETH or stablecoins onto ${p.name} by its canonical route and keep the funds there; a chain with no token yet can only reward wallets that actually live on it, and the bridge fee is usually $1–$10.`,
    `Weekly — be a resident: use two or three of the chain's native applications each week — a swap, a lend, a mint — at $20–$50 a transaction; an active address on a young chain costs roughly $5 of fees a month to maintain, and snapshots reward addresses whose balance and activity span the whole period.`,
    `Month 1 — take the name: register the chain's native name service or identity product if it has one, usually $5–$15 for a year; named, persistent addresses are the ones ecosystem programmes list first.`,
  ],
  'Liquidity Manager': (p) => [
    `Week 1 — hand over one pair: deposit about ${stakeBand(p).stake} into a ${p.name} managed position on ${chainList(p)}, choosing a pair you would be content to hold outright; management fees at this size run a few dollars a month.`,
    `Month 2 — diversify the manager: open a second, smaller managed position of about ${stakeBand(p).small} in a different pair, so the wallet shows the manager working across more than one market.`,
    `Monthly — audit the manager: ten minutes comparing the position's range and fee earnings against simply holding the pair; two straight months of underperformance is the exit signal, because churning in and out defeats both the yield and the farm.`,
  ],
  'Prediction Market': (p) => [
    `Weeks 1–4 — spread small opinions: fund about ${stakeBand(p).small} and take $10–$25 positions in at least ten different ${p.name} markets; prediction platforms count distinct markets and counterparties, not raw volume.`,
    `Months 2–3 — let some settle: trade in at least three separate months and let a share of the positions settle rather than selling everything early; a settled history is the strongest proof the account belongs to a real forecaster.`,
    `If liquidity provision exists — make one market: post about $100 of quotes in one or two thin ${p.name} markets and leave them up for several weeks; market makers are rare on young platforms, are usually remembered, and total stakes stay near the budget because prediction positions can go to zero.`,
  ],
};

const GENERIC_STEPS: StepFn = (p) => [
  `Weeks 1–4 — start with the core product: use ${p.name} the way it is meant to be used on ${chainList(p)} — at ${money(p.tvl_usd)} of TVL it is a working protocol, not a demo — two or three times in the first month, each transaction small and genuine.`,
  `Month 2 — try the second feature: a different market, vault or chain deployment of ${p.name}, so the wallet's history shows breadth of use rather than one repeated click.`,
  `Throughout the quarter — stay continuous: keep a position or balance open across the whole period; nearly every retroactive programme weights duration alongside size, and duration is the one input that cannot be bought at the last minute.`,
];

/**
 * The farm plan for one protocol, in running order: the shared week-one
 * setup, its category's core loop (or the generic loop), the step that
 * answers this protocol's own signals, and the day-90 review.
 */
export function farmSteps(p: Protocol, asOf: string): string[] {
  const maker = (p.category !== null && CATEGORY_STEPS[p.category]) || GENERIC_STEPS;
  const steps = [...SETUP_STEP(p), ...maker(p), signalStep(p, asOf), ...REVIEW_STEP(p)];
  return steps.map((s) => s.trim()).filter((s) => s.length >= 20 && s.length <= 600);
}

// ---- Board assembly ----------------------------------------------------------

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  scanned: number;
  candidates: number;
  live_set_aside: number;
  watchlist_size: number;
  fallback_multiple: number;
  multiple_samples: number;
  multiples: { category: string; multiple: number; samples: number }[];
  rows: (ScoredRow & { rank: number })[];
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const table = categoryMultiples(snapshot);
  const watch = new Set(snapshot.watchlist);
  const scored = snapshot.protocols
    .filter(isCandidate)
    .map((p) => ({
      ...scoreProtocol(p, table, snapshot.as_of),
      on_watchlist: watch.has(p.slug),
      farm_steps: farmSteps(p, snapshot.as_of),
      category_rank: 0,
      category_peers: 0,
      category_median_tvl_usd: 0,
    }));
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  // Category standing, read off the finished ranking: rows are already in
  // implied-value order, so a single pass counts each protocol's place inside
  // its own category; the median candidate TVL per category is the yardstick
  // the detail view sets beside the protocol's own size.
  const catTvls = new Map<string, number[]>();
  for (const r of scored) {
    const key = r.category ?? 'Uncategorised';
    const bucket = catTvls.get(key) ?? [];
    bucket.push(r.tvl_usd);
    catTvls.set(key, bucket);
  }
  const catSeen = new Map<string, number>();
  for (const r of scored) {
    const key = r.category ?? 'Uncategorised';
    const place = (catSeen.get(key) ?? 0) + 1;
    catSeen.set(key, place);
    r.category_rank = place;
    r.category_peers = catTvls.get(key)!.length;
    r.category_median_tvl_usd = Math.round(median(catTvls.get(key)!));
  }
  const rows = scored.map((r, i) => ({ ...r, rank: i + 1 }));
  const board: BoardRow[] = rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    rank: r.rank,
    implied_value_usd: r.implied_value_usd,
    farm_steps: r.farm_steps,
  }));
  const multiples = [...table.byCategory.entries()]
    .map(([category, v]) => ({ category, multiple: Math.round(v.multiple * 1000) / 1000, samples: v.samples }))
    .sort((a, b) => b.samples - a.samples);
  return {
    board,
    radar: {
      as_of: snapshot.as_of,
      source: snapshot.source,
      floor_usd: snapshot.floor_usd,
      scanned: snapshot.protocols.length,
      candidates: rows.length,
      live_set_aside: snapshot.protocols.length - rows.length,
      watchlist_size: snapshot.watchlist.length,
      fallback_multiple: Math.round(table.fallback * 1000) / 1000,
      multiple_samples: table.samples,
      multiples,
      rows,
    },
  };
}

/** The dashboard's data file: the same rows the board carries, with the model's workings attached. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

/** Null when the board passes the gate's shape, else the first problem found. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, outside 100..4000`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let previous = Number.POSITIVE_INFINITY;
  for (let i = 0; i < board.length; i++) {
    const row = board[i]!;
    if (!slugs.has(row.slug)) return `row ${i + 1}: slug ${row.slug} is not in the snapshot`;
    if (seen.has(row.slug)) return `row ${i + 1}: slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (row.rank !== i + 1) return `row ${i + 1}: rank is ${row.rank}, expected ${i + 1}`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) return `row ${i + 1}: implied value is not a positive whole number`;
    if (row.implied_value_usd > previous) return `row ${i + 1}: implied value rises as rank ascends`;
    previous = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `row ${i + 1}: ${row.farm_steps.length} farm steps, outside 3..12`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${i + 1}: a farm step is ${len} characters, outside 20..600`;
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist protocol ${slug} is missing from the board`;
  }
  return null;
}
