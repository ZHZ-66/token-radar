// The token radar's model, version 2: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and may add
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board.
//
// Implied value follows only from the snapshot's own figures, and the base multiple is calibrated
// from the snapshot itself instead of a flat constant:
//
//   multiple   = the median market-cap / TVL of the snapshot's live-token protocols in the same
//                category (at least 3 of them), clamped to [0.05, 1.00]; a category with fewer
//                than 3 live protocols, or no category at all, uses the global median instead.
//                The median, not the mean: one outlier token (a 400x ratio sits in this snapshot)
//                must not set the price for a whole category.
//   base       = tvl_usd x multiple
//   growth     = clamp(change_7d, -60, 120) per cent
//   growthMult = 1 + (growth / 100) x GROWTH_WEIGHT
//   maturity   = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age_days unknown: 365)
//   implied    = max(1, round(base x growthMult x maturity))
//
// The calibration is computed from the sealed snapshot on every run, so the multiples are the
// snapshot's own numbers, not a list written in advance. No protocol name is ever special-cased:
// the same function scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  multiple_floor: number;
  multiple_cap: number;
  min_category_sample: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.25,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  multiple_floor: 0.05,
  multiple_cap: 1.0,
  min_category_sample: 3,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  on_watchlist: boolean;
  risk_note: string;
  model: {
    base_multiple: number;
    category_multiple: number;
    calibration_n: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  on_watchlist: boolean;
  risk_note: string;
  category_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One category's calibration: the live-token protocols that set its multiple. */
export interface CalibrationRow {
  category: string;
  live_protocols: number;
  median_mcap_per_tvl: number;
  multiple: number;
  used_global: boolean;
}

/** The best watchlist rows on the board, in rank order: the names the radar exists to surface. */
export function watchlistTop(board: BoardRow[], n = 3): { rank: number; slug: string; name: string; implied_value_usd: number }[] {
  const top: { rank: number; slug: string; name: string; implied_value_usd: number }[] = [];
  for (const row of board) {
    if (!row.on_watchlist) continue;
    top.push({ rank: row.rank, slug: row.slug, name: row.name, implied_value_usd: row.implied_value_usd });
    if (top.length >= n) break;
  }
  return top;
}

/** The fastest-growing pre-token rows on the board, by seven-day TVL change: momentum the ranking alone does not surface. */
export function growthLeaders(board: BoardRow[], n = 3): { rank: number; slug: string; name: string; change_7d: number | null; implied_value_usd: number }[] {
  const withGrowth = board.filter((r) => r.change_7d !== null);
  withGrowth.sort((a, b) => (b.change_7d ?? 0) - (a.change_7d ?? 0) || b.implied_value_usd - a.implied_value_usd);
  return withGrowth.slice(0, n).map((r) => ({
    rank: r.rank,
    slug: r.slug,
    name: r.name,
    change_7d: r.change_7d,
    implied_value_usd: r.implied_value_usd,
  }));
}

/** One row's implied value in plain words: the TVL, the multiple, the two multipliers and the result, so a reader can check the arithmetic without opening the code. */
export function explainRow(row: BoardRow): string {
  const m = row.model;
  const multipleSource = m.calibration_n >= MODEL.min_category_sample ? `its category's median, from ${m.calibration_n} live-token protocols` : `the global median, because its category has only ${m.calibration_n} live-token protocols`;
  const growthWord = m.growth_pct > 0 ? `grew ${m.growth_pct}% in seven days` : m.growth_pct < 0 ? `fell ${Math.abs(m.growth_pct)}% in seven days` : 'was flat over seven days';
  const ageWord = row.age_days === null ? 'with no listing date on record' : `after ${row.age_days} days with no token`;
  return (
    `${row.name} is rank ${row.rank}${row.on_watchlist ? ' on the watchlist' : ''}: ` +
    `$${row.tvl_usd.toLocaleString('en-US')} of TVL times a ${m.category_multiple} multiple (${multipleSource}), ` +
    `times a ${m.growth_multiplier} growth multiplier because it ${growthWord}, ` +
    `times a ${m.maturity_multiplier} maturity multiplier ${ageWord}, ` +
    `gives an implied value of $${row.implied_value_usd.toLocaleString('en-US')}.`
  );
}

/** The highest-ranked protocol in one category: the leader a reader checks first. */
export interface CategoryLeader {
  category: string;
  rank: number;
  slug: string;
  name: string;
  implied_value_usd: number;
  on_watchlist: boolean;
}

/** The best row of every category on the board, sorted by implied value, highest first. A category with one row still names its leader, so no category hides behind the top ten. */
export function categoryLeaders(board: BoardRow[]): CategoryLeader[] {
  const best = new Map<string, BoardRow>();
  for (const row of board) {
    const key = row.category ?? 'Other';
    const current = best.get(key);
    if (!current || row.implied_value_usd > current.implied_value_usd) best.set(key, row);
  }
  const leaders: CategoryLeader[] = [];
  for (const [category, row] of best) {
    leaders.push({
      category,
      rank: row.rank,
      slug: row.slug,
      name: row.name,
      implied_value_usd: row.implied_value_usd,
      on_watchlist: row.on_watchlist,
    });
  }
  leaders.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return leaders;
}

/** One category's share of the board: how many rows it holds, what their TVL and implied value add up to, and the multiple the calibration gave it. */
export interface CategoryBreakdown {
  category: string;
  rows: number;
  watchlist_rows: number;
  total_tvl_usd: number;
  total_implied_usd: number;
  median_implied_usd: number;
  multiple: number;
  calibration_n: number;
  used_global: boolean;
}

/** Group the board by category and summarise each one, so the dashboard can show where the implied value sits instead of only who is on top. Rows are sorted by total implied value, highest first. */
export function categoryBreakdown(
  board: BoardRow[],
  calibration: { global: number; byCategory: Map<string, CalibrationRow> },
): CategoryBreakdown[] {
  const groups = new Map<string, BoardRow[]>();
  for (const row of board) {
    const key = row.category ?? 'Other';
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  const out: CategoryBreakdown[] = [];
  for (const [category, list] of groups) {
    const sorted = list.map((r) => r.implied_value_usd).sort((a, b) => a - b);
    const middle = sorted.length % 2 === 1 ? sorted[(sorted.length - 1) / 2]! : (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2;
    const cal = calibration.byCategory.get(category);
    const usedGlobal = cal === undefined || cal.live_protocols < MODEL.min_category_sample;
    out.push({
      category,
      rows: list.length,
      watchlist_rows: list.filter((r) => r.on_watchlist).length,
      total_tvl_usd: list.reduce((acc, r) => acc + r.tvl_usd, 0),
      total_implied_usd: list.reduce((acc, r) => acc + r.implied_value_usd, 0),
      median_implied_usd: Math.round(middle),
      multiple: usedGlobal ? calibration.global : cal!.multiple,
      calibration_n: cal === undefined ? 0 : cal.live_protocols,
      used_global: usedGlobal,
    });
  }
  out.sort((a, b) => b.total_implied_usd - a.total_implied_usd || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return out;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_multiple: number;
  calibration_sample: number;
  calibration: CalibrationRow[];
  category_breakdown: CategoryBreakdown[];
  category_leaders: CategoryLeader[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list of finite numbers; the mean of the two middles when even. */
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/**
 * The calibration this snapshot gives: for every category, the median market-cap / TVL of its
 * live-token protocols with a positive market cap (exchanges excluded: an exchange token is not
 * priced against its TVL), and the global median across all of them. A category with fewer than
 * `min_category_sample` live protocols falls back to the global median, so one odd token never
 * sets a whole category's price. Multiples are clamped to [multiple_floor, multiple_cap].
 */
export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): { global: number; sample: number; byCategory: Map<string, CalibrationRow> } {
  const byCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.category === 'CEX') continue;
    if (p.mcap_usd === null || p.tvl_usd <= 0 || p.mcap_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio)) continue;
    all.push(ratio);
    const key = p.category ?? 'Other';
    const list = byCategory.get(key);
    if (list === undefined) byCategory.set(key, [ratio]);
    else list.push(ratio);
  }
  const global = all.length > 0 ? round4(median(all)) : model.base_multiple;
  const rows = new Map<string, CalibrationRow>();
  for (const [category, ratios] of byCategory) {
    const med = round4(median(ratios));
    const usedGlobal = ratios.length < model.min_category_sample;
    const multiple = usedGlobal
      ? global
      : Math.min(model.multiple_cap, Math.max(model.multiple_floor, med));
    rows.set(category, { category, live_protocols: ratios.length, median_mcap_per_tvl: med, multiple, used_global: usedGlobal });
  }
  return { global, sample: all.length, byCategory: rows };
}

/** The multiple one category gets under a calibration: its own median, or the global one. */
export function multipleFor(category: string | null, calibration: { global: number; byCategory: Map<string, CalibrationRow> }): { multiple: number; n: number } {
  if (category === null) return { multiple: calibration.global, n: 0 };
  const row = calibration.byCategory.get(category);
  if (row === undefined) return { multiple: calibration.global, n: 0 };
  return { multiple: row.multiple, n: row.used_global ? 0 : row.live_protocols };
}

/** The three multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  calibration?: { global: number; byCategory: Map<string, CalibrationRow> },
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null; categoryMultiple: number; calibrationN: number } {
  const cal = calibration ?? { global: model.base_multiple, byCategory: new Map() };
  const { multiple, n } = multipleFor(protocol.category, cal);
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const base = protocol.tvl_usd * multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult));
  return { implied, growthPct, growthMult, maturityMult, age, categoryMultiple: multiple, calibrationN: n };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const calibration = calibrate(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a replacement
  // for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model, calibration);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    on_watchlist: snapshot.watchlist.includes(s.p.slug),
    risk_note: riskNote(s.p).label,
    model: {
      base_multiple: model.base_multiple,
      category_multiple: s.categoryMultiple,
      calibration_n: s.calibrationN,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('aggregator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('liquidity manager')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return `Deposit $${capital} of USDC as margin on ${name} and open one small position.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('governance')) return `Lock $${capital} in ${name} governance on ${chain} and vote on one live proposal.`;
  if (c.includes('launchpad')) return `Commit $${capital} to a ${name} sale on ${chain} and hold the allocation.`;
  if (c.includes('payment')) return `Pay $${capital} through ${name} on ${chain} and keep the receipt.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to ${chain} through its official bridge and use the funds in ${name}'s app.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The risk that belongs to the protocol's category: a short label and the one sentence that warns of it. */
export function riskNote(p: SnapshotProtocol): { label: string; text: string } {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return { label: 'Liquidation risk', text: `Watch the liquidation line: if the collateral ratio falls toward ${p.name}'s minimum, add collateral or repay before the position can be liquidated.` };
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('liquidity manager')) return { label: 'Impermanent loss', text: `Mind impermanent loss: if one side of the pair moves far, the position can end up worth less than holding the two assets separately.` };
  if (c.includes('bridge')) return { label: 'Bridge risk', text: `Bridges are the most exploited contracts in DeFi: move in two smaller transfers and confirm the first lands before sending the second.` };
  if (c.includes('staking') || c.includes('restak')) return { label: 'Lock-up risk', text: `Staking locks funds: check the unstaking delay before you deposit, so a lock-up never traps capital you need soon.` };
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return { label: 'Leverage risk', text: `Leverage cuts both ways: keep the position small and set a stop so one move cannot wipe the margin.` };
  if (c.includes('rwa')) return { label: 'Custody risk', text: `The yield depends on an off-chain issuer: read who custodies the assets and what happens if that issuer defaults.` };
  if (c.includes('insurance')) return { label: 'Policy exclusions', text: `Cover pays only on the policy's terms: read the exclusions before you buy, so a claim is not refused later.` };
  if (c.includes('curator') || c.includes('allocator') || c.includes('aggregator') || c.includes('risk')) return { label: 'Manager risk', text: `A curator's vault follows its manager's calls: check the vault's strategy and fees before you deposit.` };
  if (c.includes('stable')) return { label: 'Peg risk', text: `A stable asset can lose its peg: check what backs it and how it is redeemed before you hold it.` };
  if (c.includes('chain')) return { label: 'Chain risk', text: `A new chain can halt or fork: move a small test amount first and keep most funds on a chain you trust.` };
  if (c.includes('governance')) return { label: 'Governance risk', text: `Votes can change the rules: read the proposal before you lock funds in governance.` };
  return { label: 'Contract risk', text: `Smart contracts can fail: never deposit more than you can afford to lose, and check the protocol's audits first.` };
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const risk = riskNote(p);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: risk.text,
      cost: 'nothing but attention',
      time: '10 minutes',
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    on_watchlist: row.on_watchlist,
    risk_note: row.risk_note,
    category_multiple: row.model.category_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
/** Integrity problems in a snapshot that shape alone cannot catch: duplicate slugs, watchlist slugs with no protocol behind them, negative TVL, or a watchlist entry that already has a token. An empty list means the snapshot is consistent. */
export function snapshotIntegrity(snapshot: Snapshot): string[] {
  const problems: string[] = [];
  if (!(snapshot.floor_usd > 0)) problems.push('floor_usd is not positive');
  if (snapshot.protocols.length === 0) problems.push('no protocols in the snapshot');
  const seen = new Set<string>();
  const bySlug = new Map<string, SnapshotProtocol>();
  for (const p of snapshot.protocols) {
    if (seen.has(p.slug)) problems.push(`duplicate slug ${p.slug}`);
    seen.add(p.slug);
    bySlug.set(p.slug, p);
    if (!Number.isFinite(p.tvl_usd) || p.tvl_usd < 0) problems.push(`${p.slug} has a TVL that is not a non-negative number`);
    if (p.change_7d !== null && !Number.isFinite(p.change_7d)) problems.push(`${p.slug} has a 7-day change that is not a number`);
    if (p.mcap_usd !== null && p.mcap_usd !== -1 && (!Number.isFinite(p.mcap_usd) || p.mcap_usd < 0)) problems.push(`${p.slug} has a market cap that is not a non-negative number`);
  }
  if (snapshot.watchlist.length === 0) problems.push('the watchlist is empty');
  const watchSeen = new Set<string>();
  for (const slug of snapshot.watchlist) {
    if (watchSeen.has(slug)) problems.push(`duplicate watchlist slug ${slug}`);
    watchSeen.add(slug);
    const p = bySlug.get(slug);
    if (!p) {
      problems.push(`watchlist slug ${slug} has no protocol in the snapshot`);
      continue;
    }
    if (p.tvl_usd < snapshot.floor_usd) problems.push(`${slug} is on the watchlist below the $${snapshot.floor_usd} floor`);
    if (!isPreToken(p)) problems.push(`${slug} is on the watchlist but already has a token`);
  }
  return problems;
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const integrity = snapshotIntegrity(snapshot);
  if (integrity.length > 0) throw new SnapshotError(`snapshot fails integrity: ${integrity.slice(0, 5).join('; ')}`);
  const calibration = calibrate(snapshot, model);
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const calibrationRows: CalibrationRow[] = [...calibration.byCategory.values()].sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    global_multiple: calibration.global,
    calibration_sample: calibration.sample,
    calibration: calibrationRows,
    category_breakdown: categoryBreakdown(board, calibration),
    category_leaders: categoryLeaders(board),
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
