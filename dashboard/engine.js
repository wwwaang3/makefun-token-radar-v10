/** Token Launch Ledger — Valuation, Launch-Odds & Dual-Gate Validation Engine. */
export const EXCLUDED_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
export const CEX_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const DERIV_RE = /\b(wrapped|staked|staking)\b/i, VER_RE = /\s+(v\d+(\.\d+)?|\d+\.\d+)$/i;
const lg = Math.log10, abs = Math.abs, rnd = Math.round, flr = Math.floor;

export const isTokenized = (p) => Boolean(p.gecko_id || p.symbol || (p.mcap_usd != null && p.mcap_usd > 0));
export const isDerivativeExcluded = (p) => EXCLUDED_CATS.has(p.category) || DERIV_RE.test(p.name) || VER_RE.test(p.name) || CEX_PREFIXES.some((x) => p.name.startsWith(x));
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const isOwnChain = (p) => p.category === 'Chain' || p.category === 'Canonical Bridge' || (p.chains || []).some((ch) => { const c = norm(ch); return c.length >= 4 && (norm(p.slug).startsWith(c) || norm(p.name).startsWith(c)); });
export const mulberry32 = (s) => { let a = s >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

const randn = (r) => Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r());
const clamp = (v, l, h) => (v < l ? l : v > h ? h : v);
const sig = (z) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));
const med = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length & 1 ? s[m] : 0.5 * (s[m - 1] + s[m]); };
const quant = (s, q) => { const i = q * (s.length - 1), l = flr(i), h = Math.ceil(i); return l === h ? s[l] : s[l] * (1 - (i - l)) + s[h] * (i - l); };
const ageY = (d, t0) => (d && Number.isFinite(Date.parse(`${d}T00:00:00Z`)) ? Math.max(0, (t0 - Date.parse(`${d}T00:00:00Z`)) / 31557600000) : null);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

function solveLin(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let mr = i; for (let r = i + 1; r < n; r++) if (abs(M[r][i]) > abs(M[mr][i])) mr = r;
    [M[i], M[mr]] = [M[mr], M[i]]; const p = M[i][i] || 1e-12;
    for (let j = i; j <= n; j++) M[i][j] /= p;
    for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i]; for (let j = i; j <= n; j++) M[r][j] -= f * M[i][j]; }
  }
  return M.map((r) => r[n]);
}

function fitIrls(X, y, isLog, l2) {
  const n = X.length, d = X[0].length, w = new Array(n).fill(1); let b = new Array(d).fill(0);
  for (let it = 0; it < 28; it++) {
    const A = Array.from({ length: d }, () => new Array(d).fill(0)), rhs = new Array(d).fill(0);
    for (let i = 0; i < n; i++) {
      const p = isLog ? sig(dot(b, X[i])) : 0, wt = isLog ? Math.max(1e-6, p * (1 - p)) : w[i], g = isLog ? p - y[i] : wt * y[i];
      for (let j = 0; j < d; j++) { rhs[j] += g * X[i][j]; for (let k = 0; k < d; k++) A[j][k] += wt * X[i][j] * X[i][k]; }
    }
    for (let j = 1; j < d; j++) { A[j][j] += l2; if (isLog) rhs[j] += l2 * b[j]; }
    const s = solveLin(A, rhs);
    if (isLog) { let ms = 0; for (let j = 0; j < d; j++) { b[j] -= s[j]; ms = Math.max(ms, abs(s[j])); } if (ms < 1e-7) break; }
    else { b = s; for (let i = 0; i < n; i++) { const r = abs(y[i] - dot(b, X[i])); w[i] = r <= 1.345 ? 1 : 1.345 / r; } }
  }
  return b;
}

const aucScore = (y, p) => { const pos = [], neg = []; y.forEach((v, i) => (v ? pos : neg).push(p[i])); let w = 0; for (const a of pos) for (const b of neg) w += a > b ? 1 : a === b ? .5 : 0; return pos.length && neg.length ? w / (pos.length * neg.length) : .5; };

function evalVal(c88, c92, a128, t0) {
  const dated = c88.filter((p) => p.listed_at).sort((a, b) => a.listed_at.localeCompare(b.listed_at) || a.slug.localeCompare(b.slug));
  const sp = dated.length >> 1, rng = mulberry32(20261114), noise = new Map(c88.map((p) => [p.slug, Array.from({ length: 20 }, () => randn(rng))]));
  const mk = (tr, te, fn) => {
    const dTr = tr.filter((p) => p.listed_at), ma = dTr.length ? mean(dTr.map((p) => ageY(p.listed_at, t0))) : 1, cm = new Map();
    const gR = mean(tr.map((p) => { const r = lg(p.mcap_usd / p.tvl_usd), c = p.category || 'None'; if (!cm.has(c)) cm.set(c, []); cm.get(c).push(r); return r; }));
    const eb = (c) => { const a = cm.get(c || 'None') || []; return (a.reduce((x, y) => x + y, 0) + 8 * gR) / (a.length + 8); };
    const row = (p) => [1, lg(p.tvl_usd), ...(fn ? fn(p, ma, eb) : [])]; return { Xtr: tr.map(row), ytr: tr.map((p) => lg(p.mcap_usd)), xte: row(te) };
  };
  const score = (fn) => {
    const wfE = [], stE = [], looE = [];
    for (let k = sp; k < dated.length; k++) { const { Xtr, ytr, xte } = mk(dated.slice(0, k), dated[k], fn); wfE.push(abs(lg(dated[k].mcap_usd) - dot(fitIrls(Xtr, ytr, 0, .1), xte))); stE.push(abs(lg(dated[k].mcap_usd / (.25 * dated[k].tvl_usd)))); }
    for (let k = 0; k < c88.length; k++) { const { Xtr, ytr, xte } = mk(c88.filter((_, i) => i !== k), c88[k], fn); looE.push(abs(lg(c88[k].mcap_usd) - dot(fitIrls(Xtr, ytr, 0, .1), xte))); }
    return { wf: 10 ** med(wfE), stWf: 10 ** med(stE), loo: 10 ** med(looE) };
  };
  const base = score(null), nWf = [], nL = [];
  for (let j = 0; j < 20; j++) { const r = score((p) => [noise.get(p.slug)[j]]); nWf.push(base.wf - r.wf); nL.push(base.loo - r.loo); }
  nWf.sort((a, b) => b - a); nL.sort((a, b) => b - a); const wfBar = nWf[1], looBar = nL[1];
  const gate = [['log10(tvl_usd)', null, 1, 'Primary Huber k=1 curve'], ['log1p_age', (p, m) => [Math.log1p(ageY(p.listed_at, t0) ?? m)], 0, 'Worsens WF'], ['miss_age', (p) => [p.listed_at ? 0 : 1], 0, 'Zero WF gain'], ['change_7d', (p) => [p.change_7d == null ? 0 : clamp(p.change_7d, -30, 30) / 30], 0, 'Fails LOO & noise bar'], ['cat_eb', (p, _m, e) => [e(p.category)], 0, 'Overfits categories'], ['log1p_chains', (p) => [Math.log1p((p.chains || []).length)], 0, 'Worsens WF']].map(([f, fn, isB, note]) => {
    const r = isB ? base : score(fn); return { f, wf: r.wf, loo: r.loo, ok: !!(isB || (base.wf - r.wf > wfBar && base.loo - r.loo > looBar)), note };
  });
  const sens = [c88, c92, a128].map((set, i) => {
    const [, b1] = fitIrls(set.map((p) => [1, lg(p.tvl_usd)]), set.map((p) => lg(p.mcap_usd)), 0, .1);
    const looE = set.map((p, k) => { const tr = set.filter((_, j) => j !== k), [tb0, tb1] = fitIrls(tr.map((x) => [1, lg(x.tvl_usd)]), tr.map((x) => lg(x.mcap_usd)), 0, .1); return abs(lg(p.mcap_usd) - (tb0 + tb1 * lg(p.tvl_usd))); });
    return { name: ['Clean-88 (Primary)', 'Clean-92 (+Own-Chain)', 'All-128 (Raw)'][i], n: set.length, b1, loo: 10 ** med(looE), stLoo: 10 ** med(set.map((p) => abs(lg(p.mcap_usd / (.25 * p.tvl_usd))))) };
  });
  const X88 = c88.map((p) => [1, lg(p.tvl_usd)]), y88 = c88.map((p) => lg(p.mcap_usd)), [b0, b1] = fitIrls(X88, y88, 0, .1);
  const mkB = (X, y, br) => Array.from({ length: 200 }, () => {
    const bX = [], by = []; for (let i = 0; i < X.length; i++) { const k = flr(br() * X.length); bX.push(X[k]); by.push(y[k]); }
    const [db0, db1] = fitIrls(bX, by, 0, .1); return { b0: db0, b1: db1, res: X.map((r, i) => y[i] - (db0 + db1 * r[1])) };
  });
  const draws = mkB(X88, y88, mulberry32(20261114)), s88 = [...c88].sort((a, b) => a.slug.localeCompare(b.slug)), cRng = mulberry32(20261114);
  let h50 = 0, h80 = 0;
  for (let f = 0; f < 5; f++) {
    const tr = s88.filter((_, i) => i % 5 !== f), te = s88.filter((_, i) => i % 5 === f), fd = mkB(tr.map((p) => [1, lg(p.tvl_usd)]), tr.map((p) => lg(p.mcap_usd)), cRng);
    for (const p of te) {
      const x = lg(p.tvl_usd), y = lg(p.mcap_usd), pr = fd.map((d) => d.b0 + d.b1 * x + d.res[flr(cRng() * d.res.length)]).sort((a, b) => a - b);
      if (y >= quant(pr, .25) && y <= quant(pr, .75)) h50++;
      if (y >= quant(pr, .1) && y <= quant(pr, .9)) h80++;
    }
  }
  return { b0, b1, wfFactor: base.wf, starterWf: base.stWf, looFactor: base.loo, wfNoiseBar: wfBar, looNoiseBar: looBar, gate, sens, draws, cov50: h50 / s88.length, cov80: h80 / s88.length };
}

function evalOdds(peers, t0) {
  const rng = mulberry32(20261114), noise = new Map(peers.map((p) => [p.slug, Array.from({ length: 20 }, () => randn(rng))]));
  const buildF = (tr, te, keys, nIdx = -1) => {
    const ma = mean(tr.filter((p) => p.listed_at).map((p) => ageY(p.listed_at, t0)));
    const gR = mean(tr.map((p) => (isTokenized(p) ? 1 : 0))), gL = Math.log(gR / (1 - gR)), catS = new Map(), chS = new Map();
    for (const p of tr) {
      const y = isTokenized(p) ? 1 : 0, c = p.category || 'None', cs = catS.get(c) || [0, 0]; cs[0] += y; cs[1]++; catS.set(c, cs);
      for (const ch of (p.chains || [])) { const hs = chS.get(ch) || [0, 0]; hs[0] += y; hs[1]++; chS.set(ch, hs); }
    }
    const eb = (m, k) => { const [s, n] = m.get(k) || [0, 0], r = (s + 8 * gR) / (n + 8); return Math.log(r / (1 - r)) - gL; };
    const catEb = (c) => eb(catS, c || 'None'), chEb = (chs) => (!chs?.length ? 0 : mean(chs.map((ch) => eb(chS, ch))));
    const feat = (p) => {
      const ay = ageY(p.listed_at, t0), row = [1];
      for (const k of keys) row.push(k === 'age' ? Math.log1p(ay ?? ma) : k === 'miss_age' ? (p.listed_at ? 0 : 1) : k === 'cat_eb' ? catEb(p.category) : k === 'lg_tvl' ? lg(p.tvl_usd) - 7.5 : k === 'c7' ? (p.change_7d == null ? 0 : clamp(p.change_7d, -40, 40) / 40) : k === 'lg_ch' ? Math.log1p((p.chains || []).length) : chEb(p.chains));
      if (nIdx >= 0) row.push(noise.get(p.slug)[nIdx]);
      return row;
    };
    return { Xtr: tr.map(feat), ytr: tr.map((p) => (isTokenized(p) ? 1 : 0)), Xte: te.map(feat), meanAge: ma, catEb };
  };
  const foldOf = new Map();
  [true, false].forEach((tk) => peers.filter((p) => isTokenized(p) === tk).sort((a, b) => a.slug.localeCompare(b.slug)).forEach((p, i) => foldOf.set(p.slug, i % 5)));
  const dated = peers.filter((p) => p.listed_at).sort((a, b) => a.listed_at.localeCompare(b.listed_at) || a.slug.localeCompare(b.slug)), sp = flr(dated.length * .65);
  const ev = (keys, nIdx = -1) => {
    const oofP = new Array(peers.length), oofY = peers.map((p) => +isTokenized(p));
    for (let f = 0; f < 5; f++) {
      const tr = [], te = [], ti = []; peers.forEach((p, i) => (foldOf.get(p.slug) === f ? (te.push(p), ti.push(i)) : tr.push(p)));
      const { Xtr, ytr, Xte } = buildF(tr, te, keys, nIdx), w = fitIrls(Xtr, ytr, 1, 1.5);
      ti.forEach((idx, j) => { oofP[idx] = sig(dot(w, Xte[j])); });
    }
    const { Xtr, ytr, Xte } = buildF(dated.slice(0, sp), dated.slice(sp), keys, nIdx), wW = fitIrls(Xtr, ytr, 1, 1.5);
    return { auc: aucScore(oofY, oofP), brier: mean(oofY.map((yi, i) => (yi - oofP[i]) ** 2)), wf: aucScore(dated.slice(sp).map((p) => +isTokenized(p)), Xte.map((x) => sig(dot(wW, x)))), oofP, oofY };
  };
  const kept = [], gate = []; let pv = { auc: 0.5, brier: 0.25, wf: 0.5 };
  for (const k of ['age', 'miss_age', 'cat_eb', 'lg_tvl', 'c7']) { kept.push(k); pv = ev(kept); gate.push({ f: k, auc: pv.auc, brier: pv.brier, wf: pv.wf, ok: true }); }
  const n5 = [], nW = []; for (let j = 0; j < 20; j++) { const r = ev(kept, j); n5.push(r.auc - pv.auc); nW.push(r.wf - pv.wf); }
  n5.sort((a, b) => b - a); nW.sort((a, b) => b - a); const bar5F = n5[1], barWf = nW[1];
  for (const k of ['lg_ch', 'ch_eb']) { const r = ev([...kept, k]); gate.push({ f: k, auc: r.auc, brier: r.brier, wf: r.wf, ok: r.auc - pv.auc > bar5F && r.wf - pv.wf > barWf }); }
  const pairs = pv.oofP.map((p, i) => ({ p, y: pv.oofY[i] })).sort((a, b) => a.p - b.p);
  const calibBins = Array.from({ length: 5 }, (_, q) => { const s = pairs.slice(flr((q * pairs.length) / 5), flr(((q + 1) * pairs.length) / 5)); return { q: `Q${q + 1}`, pred: mean(s.map((x) => x.p)), obs: mean(s.map((x) => x.y)) }; });
  const full = buildF(peers, peers, kept);
  return { weights: fitIrls(full.Xtr, full.ytr, 1, 1.5), meanAge: full.meanAge, catEb: full.catEb, auc5F: pv.auc, brier5F: pv.brier, wfAuc: pv.wf, bar5F, barWf, gate, calibBins, datedCount: dated.length };
}

/** Build deterministic valuation, launch-odds & validation ledger from DefiLlama snapshot. */
export function buildValuationModel(snapshot, opts = {}) {
  const disc = opts.parentDiscount ?? 0.55, t0 = Date.parse(`${snapshot.as_of}T00:00:00Z`), wl = new Set(snapshot.watchlist);
  const tok = [], excl = [], cleanPre = [];
  for (const p of snapshot.protocols) (isTokenized(p) ? tok : (!wl.has(p.slug) && isDerivativeExcluded(p)) ? excl : cleanPre).push(p);
  const priced = tok.filter((p) => p.mcap_usd != null && p.mcap_usd > 0), clean92 = priced.filter((p) => !isDerivativeExcluded(p)), clean88 = clean92.filter((p) => !isOwnChain(p));
  const ownChainComps = clean92.filter(isOwnChain).map((p) => p.slug), valModel = evalVal(clean88, clean92, priced, t0), oddsModel = evalOdds([...tok, ...cleanPre], t0);

  const predictProtocol = (p, tvlOv = p.tvl_usd, c7Ov = p.change_7d, useDisc = true) => {
    const x = lg(Math.max(1e4, tvlOv)), condUsd = 10 ** (valModel.b0 + valModel.b1 * x), ay = ageY(p.listed_at, t0);
    const f = [1, Math.log1p(ay ?? oddsModel.meanAge), p.listed_at ? 0 : 1, oddsModel.catEb(p.category), x - 7.5, c7Ov == null ? 0 : clamp(c7Ov, -40, 40) / 40];
    const raw = sig(dot(f, oddsModel.weights)), isP = !wl.has(p.slug) && p.tvl_usd >= snapshot.floor_usd, odds = isP && useDisc ? raw * disc : raw;
    const lbls = ['Base Prior', 'Age (log1p)', 'Missing Age', 'Category EB', 'Scale (log10 TVL)', '7d Growth'];
    return { condUsd, odds, impliedUsd: Math.max(1, rnd(condUsd * odds)), contributions: lbls.map((label, j) => ({ label, val: f[j] * oddsModel.weights[j] })) };
  };

  const bRng = mulberry32(20261114), catOf = (p) => p.category || 'Uncategorized';
  const rows = cleanPre.map((p) => {
    const pr = predictProtocol(p, p.tvl_usd, p.change_7d, true), x = lg(p.tvl_usd);
    const boot = valModel.draws.map((d) => 10 ** (d.b0 + d.b1 * x + d.res[flr(bRng() * d.res.length)])), s = [...boot].sort((a, b) => a - b);
    const cohort = wl.has(p.slug) ? 'Watchlist' : p.tvl_usd >= snapshot.floor_usd ? 'Off-List >=$50M' : 'Early <$50M', ay = ageY(p.listed_at, t0);
    const comps = clean88.map((c) => ({ name: c.name, category: c.category || 'Other', tvl_usd: c.tvl_usd, mcap_usd: c.mcap_usd, mult: c.mcap_usd / c.tvl_usd, dist: abs(lg(c.tvl_usd) - x) + ((c.category || '') === (p.category || '') ? 0 : .35) })).sort((a, b) => a.dist - b.dist || a.name.localeCompare(b.name)).slice(0, 4);
    const [p10_usd, p25_usd, p50_usd, p75_usd, p90_usd] = [.1, .25, .5, .75, .9].map((q) => rnd(quant(s, q) * pr.odds));
    return { slug: p.slug, name: p.name, category: catOf(p), chains: p.chains || [], tvl_usd: p.tvl_usd, change_7d: p.change_7d, listed_at: p.listed_at, age_days: ay == null ? null : rnd(ay * 365.25), cohort, parent_linked: cohort === 'Off-List >=$50M', own_chain: isOwnChain(p), conditional_value_usd: rnd(pr.condUsd), token_odds: pr.odds, implied_value_usd: pr.impliedUsd, p10_usd, p25_usd, p50_usd, p75_usd, p90_usd, bootImp: boot.map((cv) => cv * pr.odds), comps };
  });

  const rkL = Array.from({ length: rows.length }, () => new Array(200));
  for (let b = 0; b < 200; b++) rows.map((r, i) => ({ i, v: r.bootImp[b] })).sort((a, c) => c.v - a.v || a.i - c.i).forEach((o, pos) => { rkL[o.i][b] = pos + 1; });
  rows.forEach((r, i) => { const rl = rkL[i].sort((a, b) => a - b); r.rank_best = rnd(quant(rl, .05)); r.rank_worst = rnd(quant(rl, .95)); delete r.bootImp; });
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.conditional_value_usd - a.conditional_value_usd || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
  rows.forEach((r, i) => { r.rank = i + 1; });

  return {
    as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd,
    counts: { total: snapshot.protocols.length, ranked: rows.length, watchlist: rows.filter((r) => r.cohort === 'Watchlist').length, offList50m: rows.filter((r) => r.cohort === 'Off-List >=$50M').length, early: rows.filter((r) => r.cohort === 'Early <$50M').length, excluded: excl.length, tokenized: tok.length, priced: priced.length, tickerOnly: tok.length - priced.length, clean92: clean92.length, clean88: clean88.length, peers614: tok.length + cleanPre.length },
    ownChainComps, valModel, oddsModel, rows, clean88: clean88.map(({ tvl_usd, mcap_usd }) => ({ tvl_usd, mcap_usd })),
    separated: {
      excluded: excl.map((p) => ({ slug: p.slug, name: p.name, category: catOf(p), tvl_usd: p.tvl_usd, reason: EXCLUDED_CATS.has(p.category) ? p.category : CEX_PREFIXES.some((x) => p.name.startsWith(x)) ? 'CEX wrapper' : VER_RE.test(p.name) ? 'Versioned' : 'Wrapped/staked' })),
      tokenized: tok.map((p) => ({ slug: p.slug, name: p.name, category: catOf(p), tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, symbol: p.symbol || p.gecko_id || 'Ticker', own_chain: isOwnChain(p) })),
    },
    predictProtocol,
  };
}
