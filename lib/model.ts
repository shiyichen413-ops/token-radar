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

/** Score one candidate protocol with the four-part model. */
export function scoreProtocol(p: Protocol, table: MultipleTable, asOf: string): Omit<ScoredRow, 'farm_steps' | 'on_watchlist'> {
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
  };
}

// ---- Farm plans -------------------------------------------------------------
// Concrete steps per category, parameterised with the protocol's own name,
// chains and size. Every step names an action, a rough cost and a cadence or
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

type StepFn = (p: Protocol) => string[];

const UNIVERSAL_TAIL: StepFn = (p) => [
  `Keep a dated log of every ${p.name} action — deposits, trades, votes, claims — in a spreadsheet; if a snapshot-based airdrop ever comes, this log is how you prove the wallet's history in an afternoon instead of reconstructing it.`,
  `Review the position monthly for about 15 minutes: check the protocol's own announcements for a token or points programme, and rebalance if your ${p.name} exposure drifts far from the size you chose at the start.`,
];

const CATEGORY_STEPS: Record<string, StepFn> = {
  Dexs: (p) => [
    `Open ${p.name} on ${chainList(p)} and connect a fresh wallet funded with about $500; a dedicated farming wallet keeps this activity separate from your main funds and costs nothing but ten minutes to set up.`,
    `Provide liquidity to ${p.name}'s deepest stable or blue-chip pool with $300–$400 split evenly on both sides; expect roughly $1–$5 of network fees on an L2, more on mainnet, and accept that impermanent loss is the real cost of this step.`,
    `Swap small amounts through ${p.name} two or three times a week for six to eight weeks — $25–$100 per swap is enough to look like a real user; total fee cost stays under about $20 on cheap chains.`,
    `Hold the LP position for at least 60 days rather than hopping pools weekly; long-lived liquidity is the behaviour points programmes and retroactive drops most often weight, and it avoids paying entry and exit fees twice.`,
  ],
  Lending: (p) => [
    `Deposit about $400 of a blue-chip asset as collateral on ${p.name} via ${chainList(p)}; on an L2 the deposit transaction costs under $1, on Ethereum mainnet budget $5–$15 in gas.`,
    `Borrow a small, safe amount against it — no more than 30% of the collateral's value — hold the borrowed asset for a few days, then repay in full; one borrow-and-repay cycle takes a week and costs only the interest spread, usually under $2 at this size.`,
    `Repeat the deposit-and-borrow cycle in at least three separate months so the wallet shows a lending history across time, not a single weekend of activity; each repeat costs under an hour.`,
    `Watch the health factor weekly and keep it comfortably above 1.5; a liquidation would cost far more than any airdrop this position could plausibly earn, so size the borrow conservatively from day one.`,
  ],
  Derivatives: (p) => [
    `Fund a dedicated wallet with about $300 and open a first small perpetual or options position on ${p.name} (${chainList(p)}); keep the position under $100 of notional until you know the interface, which takes one evening to learn.`,
    `Trade modest size two or three days a week for six weeks — a few hundred dollars of daily volume is plenty — and close each week flat at least once; realistic fee cost is $10–$30 in total at this size.`,
    `Use the protocol's non-trading features too where they exist: stake nothing you cannot lose, but vote, join its testnet or beta markets, and try one hedged position; breadth of use is cheap to show and hard to fake later.`,
    `Cap total losses at the $300 stake: leveraged products can take the whole deposit, so treat the stake as the price of the farm and never top it up chasing a points target.`,
  ],
  'Risk Curators': (p) => [
    `Pick one of ${p.name}'s curated vaults on ${chainList(p)} whose underlying markets you understand, and deposit about $400 of the vault's base asset; the deposit costs under $2 in fees on most chains.`,
    `Leave the deposit untouched for at least 90 days: curator vaults reward patience in their reporting, and a balance that survives a full quarter is the clearest signal of a real allocator rather than a mercenary.`,
    `Move a second, smaller deposit of about $150 into a different ${p.name} vault in a later month, so the wallet shows allocation decisions across time and across strategies, not one lucky deposit.`,
    `Read the curator's risk notes for your vaults once a month — fifteen minutes — and withdraw promptly if the underlying markets change character; farming never justifies holding a vault you no longer understand.`,
  ],
  'Onchain Capital Allocator': (p) => [
    `Deposit about $400 into ${p.name}'s main allocation product on ${chainList(p)} and note the entry date; allocator tokens and points, when they exist, almost always look at holding period as well as size.`,
    `Add a second deposit of roughly half the first size four to six weeks later, so the wallet's average balance grows over time instead of arriving in one snapshot-sized lump.`,
    `Keep the combined position for at least one full quarter and avoid partial withdrawals in between; each withdrawal resets the story the balance tells, and the fees saved are small at this size.`,
    `Spend twenty minutes reading ${p.name}'s allocation reports so you can say where the capital actually goes; if the strategy turns out to be something you would not hold directly, exit and farm elsewhere.`,
  ],
  RWA: (p) => [
    `Complete ${p.name}'s onboarding or KYC if the product requires it — typically 20 minutes with a passport or ID — because real-world-asset platforms can only ever reward wallets that are allowed to hold the asset.`,
    `Make a first purchase or deposit of about $500 into ${p.name}'s flagship real-world asset on ${chainList(p)}; check the minimum first, since some RWA products set $1,000+ minimums that change the maths of the farm.`,
    `Hold the position through at least two full yield or reporting periods — usually two to six months — since RWA activity is measured in quarters, and early exits often forfeit the accrual that makes the wallet visible.`,
    `Add one smaller follow-on transaction in a later period, even $100, so the account shows continuing use across periods rather than a single one-off purchase.`,
  ],
  Yield: (p) => [
    `Deposit about $400 of a stablecoin or blue-chip asset into ${p.name}'s main vault on ${chainList(p)}; the deposit transaction costs under $2 on most chains, and the position starts earning the vault's ordinary yield immediately.`,
    `Leave the deposit in place for at least 90 days without withdrawing; yield vaults are the classic snapshot farm, and a balance present at several monthly checkpoints is worth more than a larger one that stayed a week.`,
    `Claim or compound the yield at least twice during the hold — small transactions, a few cents of fees each — so the wallet shows an owner who tends the position, not a forgotten deposit.`,
    `If ${p.name} runs more than one vault, spread a second $150 deposit into a different vault in month two; breadth across a protocol's products is cheap evidence of a genuine user.`,
  ],
  'Yield Aggregator': (p) => [
    `Deposit about $400 into one of ${p.name}'s auto-compounding vaults on ${chainList(p)}, choosing a vault whose underlying pool you could explain in one sentence; entry fees at this size are a few dollars at most.`,
    `Keep the position for a full quarter and let the auto-compounding run — the growing share balance is itself a record of time in the protocol that no last-minute deposit can imitate.`,
    `Open a second vault position of about $150 in a different asset a month later, so the wallet interacts with more than one of ${p.name}'s strategies over time.`,
    `Withdraw once, partially — say a quarter of the position — near the end of the quarter and redeposit it a week later; a wallet that has used both directions of the product reads as a customer, not a squat.`,
  ],
  CDP: (p) => [
    `Open a small vault or trove on ${p.name} (${chainList(p)}) with about $500 of collateral and mint no more than 25–30% of its value in the protocol's stablecoin; the open transaction costs a few dollars of gas on most chains.`,
    `Hold the debt position open for at least 60 days, checking the collateral ratio weekly and topping up collateral if it drifts toward the liquidation line; five minutes a week is the whole maintenance cost.`,
    `Use the minted stablecoin inside the same ecosystem — hold it or deposit it in a partner pool — rather than selling it immediately, so the wallet shows the full CDP loop the protocol is built around.`,
    `Repay a slice of the debt and redraw it once during the hold; two borrowing events in different months make the position look operated, not parked, and cost only the interest on the redrawn slice.`,
  ],
  'Basis Trading': (p) => [
    `Deposit about $500 into ${p.name}'s basis or delta-neutral product on ${chainList(p)} after reading how it hedges; the strategy's risk is in the hedge, so twenty minutes of reading is the first real cost.`,
    `Hold for at least one full funding cycle — typically a quarter — because basis returns and any points attached to them are tallied over periods, not days.`,
    `Add a second deposit of about $200 in a later month to show the position is a standing allocation rather than a one-week punt timed to a rumour.`,
    `Track the product's reported funding PnL monthly and set an exit rule in advance — for example, leave if the hedge leg is changed or the yield falls below cash for two straight months.`,
  ],
  Chain: (p) => [
    `Bridge about $200 of ETH or stablecoins onto ${p.name} using its canonical route and keep the funds there; a chain with no token yet can only reward wallets that actually live on it, and the bridge fee is usually $1–$10.`,
    `Use two or three of the chain's native applications each week — a swap, a lend, a mint — with $20–$50 transactions; an active address on a young chain is cheap to maintain at roughly $5 of fees a month.`,
    `Hold a small balance on ${p.name} continuously for at least three months rather than bridging in and out; chain-level snapshots reward addresses whose balance and activity span the whole period.`,
    `Register the chain's native name service or identity product if it has one — usually $5–$15 for a year — since named, persistent addresses are the ones ecosystem programmes list first.`,
  ],
  'Liquidity Manager': (p) => [
    `Deposit about $400 into one of ${p.name}'s managed liquidity positions on ${chainList(p)}, picking a pair you would be content to hold outright; management fees at this size run a few dollars a month.`,
    `Leave the position under management for at least 90 days — the product's whole point is that it rebalances for you, and churning in and out defeats both the yield and the farm.`,
    `Open a second, smaller managed position in a different pair after the first month, so the wallet shows use of the manager across more than one market.`,
    `Check the position's range and fee earnings monthly for ten minutes; if the manager underperforms simply holding the pair for two straight months, withdraw and manage the liquidity yourself.`,
  ],
  'Prediction Market': (p) => [
    `Fund a wallet with about $200 and take small positions — $10–$25 each — in at least ten different ${p.name} markets over the first month; prediction platforms count distinct markets and counterparties, not just volume.`,
    `Trade in at least three separate months and let some positions settle rather than selling everything early; a settled history is the strongest proof the account belongs to a real forecaster.`,
    `Provide liquidity to one or two thin markets with about $100 if ${p.name} supports it, and leave the quotes up for several weeks; market makers are rare on young platforms and are usually remembered.`,
    `Keep total stakes near the $200 budget: prediction positions can go to zero, so the farm's cost is the entertainment budget, never money earmarked for anything else.`,
  ],
};

const GENERIC_STEPS: StepFn = (p) => [
  `Open ${p.name} on ${chainList(p)}, connect a dedicated wallet and make a first real deposit or transaction of about $300–$500; a separate farming wallet costs ten minutes to create and keeps the activity cleanly attributable.`,
  `Use ${p.name}'s core product the way it is meant to be used — at its ${money(p.tvl_usd)} of TVL it is a working protocol, not a demo — two or three times a month for at least three months, keeping each transaction small and genuine.`,
  `Hold a continuous position or balance with ${p.name} across at least one full quarter; nearly every retroactive programme weights duration alongside size, and duration is the one input that cannot be bought at the last minute.`,
  `Try a second feature of the protocol in a later month — a different market, vault or chain deployment — so the wallet's history shows breadth of use rather than a single repeated click.`,
];

/** The farm plan for one protocol: its category's steps, or the generic plan, plus the universal tail. */
export function farmSteps(p: Protocol): string[] {
  const maker = (p.category !== null && CATEGORY_STEPS[p.category]) || GENERIC_STEPS;
  const steps = [...maker(p), ...UNIVERSAL_TAIL(p)];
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
    .map((p) => ({ ...scoreProtocol(p, table, snapshot.as_of), on_watchlist: watch.has(p.slug), farm_steps: farmSteps(p) }));
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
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
