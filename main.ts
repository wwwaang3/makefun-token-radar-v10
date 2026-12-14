import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildValuationModel } from './dashboard/engine.js';
import { DEFAULT_SCENARIO, evaluateFarmPlan } from './dashboard/farm-plan.js';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

interface Protocol {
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

interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  conditional_value_usd: number;
  token_odds: number;
  cohort: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  p10_usd: number;
  p25_usd: number;
  p75_usd: number;
  p90_usd: number;
  rank_best: number;
  rank_worst: number;
  verdict: string;
  expected_drop_usd: number;
  net_ev_usd: number;
  net_per_hour_usd: number;
  farm_steps: string[];
}

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEq === undefined ? fallback : withEq.slice(name.length + 3);
}

function boardIssue(rows: BoardRow[], snapshot: Snapshot): string | null {
  if (!Array.isArray(rows) || rows.length < 100 || rows.length > 4000) {
    return `board must hold 100..4000 rows (got ${rows?.length ?? 0})`;
  }
  const bySlug = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  const ranks = new Set<number>();
  let prevVal = Infinity;
  let allSame = true;
  const firstVal = rows[0]!.implied_value_usd;

  for (const r of rows) {
    if (!r.slug || r.slug.length > 128 || /\s/.test(r.slug) || !bySlug.has(r.slug)) return `invalid slug: ${r.slug}`;
    if (seen.has(r.slug)) return `duplicate slug: ${r.slug}`;
    seen.add(r.slug);
    if (!r.name || !r.name.trim()) return `empty name on ${r.slug}`;
    if (!Number.isSafeInteger(r.rank) || r.rank < 1 || r.rank > rows.length || ranks.has(r.rank)) {
      return `invalid rank ${r.rank} on ${r.slug}`;
    }
    ranks.add(r.rank);
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 100_000_000_000_000) {
      return `invalid implied_value_usd on ${r.slug}`;
    }
    if (r.implied_value_usd !== firstVal) allSame = false;
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      return `farm_steps count invalid on ${r.slug}`;
    }
    for (const s of r.farm_steps) {
      const len = String(s).trim().length;
      if (len < 20 || len > 600) return `farm_step length ${len} out of bounds on ${r.slug}`;
    }
  }
  if (allSame) return 'all implied_value_usd values are identical';

  const ordered = [...rows].sort((a, b) => a.rank - b.rank);
  for (const r of ordered) {
    if (r.implied_value_usd > prevVal) return `implied_value_usd increased at rank ${r.rank}`;
    prevVal = r.implied_value_usd;
  }
  for (const w of snapshot.watchlist) {
    if (!seen.has(w)) return `watchlist slug missing from board: ${w}`;
  }
  return null;
}

function copyDirFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const src = join(from, name);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(to, name));
    copied.push(name);
  }
  return copied;
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token-launch-ledger: no snapshot at ${inputFile}\n`);
  process.exit(2);
}

const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const snapshot = JSON.parse(readFileSync(inputFile, 'utf8')) as Snapshot;
const model = buildValuationModel(snapshot);

const board: BoardRow[] = model.rows.map((r) => {
  const farm = evaluateFarmPlan(r, DEFAULT_SCENARIO);
  return {
    slug: r.slug,
    name: r.name,
    rank: r.rank,
    implied_value_usd: r.implied_value_usd,
    conditional_value_usd: r.conditional_value_usd,
    token_odds: Number(r.token_odds.toFixed(6)),
    cohort: r.cohort,
    category: r.category,
    chains: r.chains,
    tvl_usd: r.tvl_usd,
    change_7d: r.change_7d,
    listed_at: r.listed_at,
    p10_usd: r.p10_usd,
    p25_usd: r.p25_usd,
    p75_usd: r.p75_usd,
    p90_usd: r.p90_usd,
    rank_best: r.rank_best,
    rank_worst: r.rank_worst,
    verdict: farm.verdict,
    expected_drop_usd: farm.expectedDrop,
    net_ev_usd: farm.netEvUsd,
    net_per_hour_usd: farm.netPerHour,
    farm_steps: farm.farm_steps,
  };
});

const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token-launch-ledger: board gate failure: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);

// Compact deterministic data.js for browser refit & zero-drift parity audit
const compactExpected = board.map((r) => [r.slug, r.rank, r.implied_value_usd, r.net_ev_usd]);
const dataJs = [
  `window.__RADAR_DATA__ = ${JSON.stringify(snapshot)};`,
  `window.__BOARD_EXPECTED__ = ${JSON.stringify(compactExpected)};`,
  '',
].join('\n');
writeFileSync(join(out, 'data.js'), dataJs);

const dashFiles = copyDirFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyDirFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token-launch-ledger: screenshots/ holds ${shots.length} image(s), need 3..4\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token-launch-ledger: invalid screenshot name ${name}\n`);
    process.exit(1);
  }
}

const dossier = buildDossier(out, {
  text_max_bytes: TEXT_MAX_BYTES,
  screenshots: SCREENSHOT_CAPS,
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
});
writeFileSync(join(out, 'dossier.json'), dossier);

process.stdout.write(
  `token-launch-ledger: ${model.counts.total} protocols (${model.counts.ranked} ranked: ${model.counts.watchlist} watchlist, ${model.counts.offList50m} off-list, ${model.counts.early} early | ${model.counts.excluded} excluded | ${model.counts.tokenized} tokenized)\n` +
    `token-launch-ledger: Clean-88 Huber k=1 WF=${model.valModel.wfFactor.toFixed(2)}x vs Starter ${model.valModel.starterWf.toFixed(2)}x | 614-Peer AUC=${model.oddsModel.auc5F.toFixed(3)} Brier=${model.oddsModel.brier5F.toFixed(3)} WF=${model.oddsModel.wfAuc.toFixed(3)}\n` +
    `token-launch-ledger: wrote ${dashFiles.length} dashboard files, ${shots.length} screenshots, dossier=${dossier.length} bytes\n`,
);
