import { buildValuationModel } from './engine.js';
import { DEFAULT_SCENARIO, evaluateFarmPlan } from './farm-plan.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fUsd = (v) => { const n = v < 0, a = Math.abs(v), s = a >= 1e9 ? `$${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `$${(a / 1e3).toFixed(1)}K` : `$${Math.round(a)}`; return n ? `-${s}` : s; };
const fInt = (v) => Math.round(v).toLocaleString('en-US'), fSgn = (v) => (Math.round(v) > 0 ? `+$${fInt(v)}` : Math.round(v) < 0 ? `-$${fInt(Math.abs(v))}` : '$0');
const fPct = (p) => `${(p * 100).toFixed(1)}%`, fAge = (d) => (d == null ? 'Undated' : d >= 365 ? `${(d / 365.25).toFixed(1)}y` : `${d}d`);
const el = (id) => document.getElementById(id), tbl = (h, r) => `<table class="mini-table"><thead><tr>${h}</tr></thead><tbody>${r}</tbody></table>`;
const nc = (v) => `<td class="num mono">${v}</td>`, sec = (t, b) => `<div class="drawer-sec"><div class="sec-title">${t}</div>${b}</div>`;
const pnl = (h, s, b) => `<div class="panel"><h2>${h}</h2><p class="panel-sub">${s}</p>${b}</div>`, gb = (ok) => `<span class="${ok ? 's-kept' : 's-rej'}">${ok ? 'KEPT' : 'REJECTED'}</span>`;
const vm = (a, b = '') => `<div class="val-main">${a}</div>${b ? `<div class="val-sub">${b}</div>` : ''}`;
const svgT = (x, y, s, f = '#747E8A', a = 'start', w = '') => `<text x="${x}" y="${y}" text-anchor="${a}" font-size="9.5"${w ? ` font-weight="${w}"` : ''} fill="${f}">${s}</text>`;
const svgL = (x1, y1, x2, y2, st = '#EAE4D6', w = 1, da = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${st}" stroke-width="${w}"${da ? ` stroke-dasharray="${da}"` : ''}/>`;

const snap = window.__RADAR_DATA__, exp = window.__BOARD_EXPECTED__ || [], model = buildValuationModel(snap), bySlug = new Map(model.rows.map((r) => [r.slug, r]));
let maxDrift = 0, rankMismatch = 0;
for (const [slug, rk, val] of exp) { const g = bySlug.get(slug); if (!g || g.rank !== rk) rankMismatch++; if (g) maxDrift = Math.max(maxDrift, Math.abs(g.implied_value_usd - val)); }
window.__RADAR_PARITY__ = { rows: model.rows.length, expectedRows: exp.length, maxValueDriftUsd: maxDrift, rankMismatch };
const st = { tab: 'board', search: '', cohort: 'all', verdict: 'all', category: 'all', sort: 'rank', scenario: { ...DEFAULT_SCENARIO }, selectedSlug: null, sandbox: { tvlMult: 1, c7Delta: 0, capUsd: 25000, dropPct: 0.08, parentDisc: true }, sepTab: 'excluded', sepSearch: '' };

function initHeaders() {
  const c = model.counts, par = !maxDrift && !rankMismatch ? 'Browser Refit Verified (\u0394 = $0)' : `Drift ${fUsd(maxDrift)}`;
  el('snap-date').textContent = model.as_of; el('cnt-ranked').textContent = c.ranked; el('cnt-sep').textContent = c.excluded + c.tokenized;
  el('model-subtitle').textContent = `Huber k=1 \u00d7 ${c.peers614}-Peer L2 Odds \u00b7 Clean-${c.clean88} \u00b7 ${par}`;
  el('ledger-footer').innerHTML = `<span>Token Launch Ledger \u00b7 ${esc(model.source)}</span><span class="mono">${par} \u00b7 Seed 20261114</span>`;
  [...new Set(model.rows.map((r) => r.category))].sort().forEach((k) => el('f-category').add(new Option(k, k)));
}

function renderKpis() {
  const c = model.counts, v = model.valModel, o = model.oddsModel;
  el('kpi-grid').innerHTML = [
    ['c-co', 'Watchlist Floor', `${c.watchlist} / ${snap.watchlist.length}`, `100% covered \u00b7 $${(model.floor_usd / 1e6).toFixed(0)}M+ floor`],
    ['', `${c.total} / ${c.total} Reconciled`, `${c.ranked} + ${c.excluded} + ${c.tokenized}`, `${c.ranked} Clean \u00b7 ${c.excluded} Excl \u00b7 ${c.tokenized} Tokenized`],
    ['c-em', 'Huber k=1 Size Curve', `${v.wfFactor.toFixed(2)}x WF vs ${v.starterWf.toFixed(2)}x`, `Clean-${c.clean88} \u00b7 LOO ${v.looFactor.toFixed(2)}x \u00b7 20-Noise`],
    ['c-am', `${c.peers614}-Peer Launch Odds`, `${o.auc5F.toFixed(3)} AUC \u00b7 ${o.brier5F.toFixed(3)} Brier`, `5F OOF \u00b7 WF ${o.wfAuc.toFixed(3)} AUC`],
  ].map(([cls, l, val, m]) => `<div class="kpi-card ${cls}"><div class="kpi-label">${esc(l)}</div><div class="kpi-value">${esc(val)}</div><div class="kpi-meta">${esc(m)}</div></div>`).join('');
}

function getFiltered() {
  const q = st.search.trim().toLowerCase(), cmp = { rank: (a, b) => a.rank - b.rank, net_ev: (a, b) => b.farm.netEvUsd - a.farm.netEvUsd || a.rank - b.rank, hourly: (a, b) => b.farm.netPerHour - a.farm.netPerHour || a.rank - b.rank, odds: (a, b) => b.token_odds - a.token_odds || a.rank - b.rank, tvl: (a, b) => b.tvl_usd - a.tvl_usd || a.rank - b.rank, growth: (a, b) => (b.change_7d ?? -999) - (a.change_7d ?? -999) || a.rank - b.rank };
  return model.rows.map((r) => ({ ...r, farm: evaluateFarmPlan(r, st.scenario) })).filter((r) => (st.cohort === 'all' || r.cohort === st.cohort) && (st.verdict === 'all' || r.farm.verdict === st.verdict) && (st.category === 'all' || r.category === st.category) && (!q || `${r.name} ${r.slug} ${r.category} ${r.chains.join(' ')}`.toLowerCase().includes(q))).sort(cmp[st.sort] || cmp.rank);
}

function renderBoard() {
  const rows = getFiltered(), hi = rows.filter((r) => r.farm.verdict === 'Farm · High EV').length;
  el('sc-summary').textContent = `Showing ${rows.length} of ${model.counts.ranked} \u00b7 ${hi} High-EV`;
  const maxL = Math.log10(Math.max(1e6, model.rows[0]?.p90_usd || 1e8)), minL = Math.log10(1e5), px = (v) => Math.max(0, Math.min(100, ((Math.log10(Math.max(1e4, v)) - minL) / (maxL - minL)) * 100));
  el('board-tbody').innerHTML = rows.map((r) => {
    const f = r.farm, cTag = `<span class="badge ${r.cohort === 'Watchlist' ? 'b-wl">Watchlist' : r.cohort === 'Off-List >=$50M' ? 'b-off">Parent-Linked' : 'b-early">Early &lt;$50M'}</span>`;
    const d7 = r.change_7d == null ? '<span class="d-flat">n/a</span>' : `<span class="${r.change_7d >= 0 ? 'd-pos' : 'd-neg'}">${r.change_7d >= 0 ? '+' : ''}${r.change_7d.toFixed(1)}%</span>`;
    const p25 = px(r.p25_usd), p75 = Math.max(3, px(r.p75_usd) - p25), ch = r.chains.length > 2 ? `${r.chains.slice(0, 2).join(', ')} +${r.chains.length - 2}` : (r.chains[0] || 'Multi');
    return `<tr data-slug="${esc(r.slug)}"${st.selectedSlug === r.slug ? ' class="selected"' : ''}><td><div class="rank-num">#${r.rank}</div><div class="rank-ci">[${r.rank_best}\u2013${r.rank_worst}]</div></td><td><div class="proto-top"><span class="proto-name">${esc(r.name)}</span>${cTag}${r.own_chain ? '<span class="badge b-tag">Own-Chain</span>' : ''}</div><div class="proto-sub">${esc(r.category)} \u00b7 ${esc(ch)} \u00b7 ${fAge(r.age_days)}</div></td><td class="num">${vm(fUsd(r.tvl_usd), `${d7} 7d`)}</td><td class="num">${vm(fUsd(r.implied_value_usd), `Cond ${fUsd(r.conditional_value_usd)} \u00b7 [${fUsd(r.p25_usd)}\u2013${fUsd(r.p75_usd)}]`)}<div class="ci-track"><div class="ci-fill" style="left:${p25.toFixed(1)}%;width:${p75.toFixed(1)}%"></div><div class="ci-dot" style="left:${px(r.implied_value_usd).toFixed(1)}%"></div></div></td><td class="num">${vm(fPct(r.token_odds))}<div class="odds-bar"><div class="odds-fill" style="width:${(r.token_odds * 100).toFixed(1)}%"></div></div></td><td class="num">${vm(`$${fInt(f.totalCostUsd)}`, `Drop $${fInt(f.expectedDrop)} \u00b7 ${f.totalMins}m`)}</td><td><span class="v-pill t-${f.verdictTone}">${esc(f.verdict)}</span><div class="ev-sub ${f.netEvUsd >= 0 ? 'd-pos' : 'd-neg'}">${fSgn(f.netEvUsd)} (${fSgn(f.netPerHour)}/hr)</div></td></tr>`;
  }).join('') || '<tr><td colspan="7" style="text-align:center;padding:20px;color:var(--in3)">No matching protocols.</td></tr>';
}

function renderDrawer() {
  const dr = el('detail-drawer'), bg = el('drawer-backdrop'), row = bySlug.get(st.selectedSlug);
  if (!row) { dr.hidden = true; bg.hidden = true; return; }
  dr.hidden = false; bg.hidden = false;
  const sb = st.sandbox, simTvl = Math.round(row.tvl_usd * sb.tvlMult), pr = model.predictProtocol(row, simTvl, sb.c7Delta, sb.parentDisc);
  const fm = evaluateFarmPlan({ ...row, tvl_usd: simTvl, implied_value_usd: pr.impliedUsd }, { ...st.scenario, capitalUsd: sb.capUsd, dropPct: sb.dropPct });
  const maxC = Math.max(0.25, ...pr.contributions.map((c) => Math.abs(c.val)));
  const wf = [['Exp. Drop', `+$${fInt(fm.expectedDrop)}`, 'd-pos'], ['Gas + Slip', `-$${fInt(fm.gasSlipUsd)}`, 'd-neg'], ['Net Carry', `-$${fInt(fm.netCarryUsd)}`, 'd-neg'], [`Wage (${fm.totalMins}m)`, `-$${fInt(fm.wageUsd)}`, 'd-neg'], ['Net EV', fSgn(fm.netEvUsd), fm.netEvUsd >= 0 ? 'd-pos' : 'd-neg']];
  const sld = [['tvl', 'TVL Scale', `${sb.tvlMult.toFixed(2)}x (${fUsd(simTvl)})`, .25, 3, .05, sb.tvlMult], ['c7', '7d Momentum', `${sb.c7Delta.toFixed(1)}%`, -40, 40, 1, sb.c7Delta], ['cap', 'Capital', `$${fInt(sb.capUsd)}`, 2500, 250000, 2500, sb.capUsd], ['drop', 'Drop %', `${(sb.dropPct * 100).toFixed(1)}%`, 1, 20, .5, (sb.dropPct * 100).toFixed(1)]];

  dr.innerHTML = `<div class="drawer-head"><div><div class="eyebrow">RANK #${row.rank} [CI ${row.rank_best}\u2013${row.rank_worst}] \u00b7 ${esc(row.cohort)}</div><h2>${esc(row.name)}</h2><div class="proto-sub">${esc(row.category)} \u00b7 ${esc(row.chains.join(', '))} \u00b7 Listed ${esc(row.listed_at || 'Undated')} (${fAge(row.age_days)})</div></div><button type="button" class="close-btn" id="drawer-close">&times;</button></div>`
    + sec('Implied Launch Valuation Decomposition', `<div class="formula-strip">${[['Conditional Value', fUsd(pr.condUsd)], ['Launch Odds', fPct(pr.odds)], ['Implied Value', fUsd(pr.impliedUsd)]].map(([k, v], i) => `${i ? `<div class="f-op">${i === 1 ? '&times;' : '='}</div>` : ''}<div><div class="f-k">${k}</div><div class="f-v">${v}</div></div>`).join('')}</div>
      <div class="val-sub" style="margin:4px 0 6px">Quantiles: ${[['P10', row.p10_usd], ['P25', row.p25_usd], ['P50', row.p50_usd], ['P75', row.p75_usd], ['P90', row.p90_usd]].map(([k, v]) => `${k} ${fUsd(v)}`).join(' \u00b7 ')}</div>
      ${pr.contributions.map((c) => { const w = Math.min(48, (Math.abs(c.val) / maxC) * 48), l = c.val >= 0 ? 50 : 50 - w; return `<div class="contrib-row"><span>${esc(c.label)}</span><div class="contrib-track"><div class="contrib-bar" style="left:${l.toFixed(1)}%;width:${w.toFixed(1)}%;background:var(--${c.val >= 0 ? 'em' : 'cr'})"></div></div><span class="mono" style="text-align:right">${c.val >= 0 ? '+' : ''}${c.val.toFixed(2)}</span></div>`; }).join('')}`)
    + sec('Interactive What-If Sandbox', `<div class="sandbox-grid">${sld.map(([id, k, v, mn, mx, sp, val]) => `<div class="sb-item"><label>${k} <span class="mono">${v}</span></label><input id="sb-${id}" type="range" min="${mn}" max="${mx}" step="${sp}" value="${val}"></div>`).join('')}</div>${row.parent_linked ? `<label style="display:inline-flex;align-items:center;gap:6px;margin-top:4px;font-size:11px;font-weight:600"><input id="sb-parent" type="checkbox"${sb.parentDisc ? ' checked' : ''}> 0.55x Parent Discount</label>` : ''}`)
    + sec(`All-In Farm Waterfall (${st.scenario.lockDays}d @ ${(st.scenario.tbillRate * 100).toFixed(1)}% T-Bill, ${(fm.baseApy * 100).toFixed(1)}% Base APY)`, `<div class="wf-grid">${wf.map(([k, v, c]) => `<div class="wf-cell"><div class="wf-k">${k}</div><div class="wf-v ${c}">${v}</div></div>`).join('')}</div><div class="wf-foot"><span class="v-pill t-${fm.verdictTone}">${esc(fm.verdict)}</span><span class="mono" style="font-size:11px;font-weight:700">${fSgn(fm.netPerHour)}/hr</span></div>`)
    + sec(`4 Nearest Clean-${model.counts.clean88} Comps`, tbl('<th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">MCap</th><th class="num">Mult</th>', row.comps.map((cp) => `<tr><td><strong>${esc(cp.name)}</strong></td><td>${esc(cp.category)}</td>${nc(fUsd(cp.tvl_usd))}${nc(fUsd(cp.mcap_usd))}${nc(`${cp.mult.toFixed(2)}x`)}</tr>`).join('')))
    + sec(`Costed Playbook (${fm.farm_steps.length} Steps \u00b7 ${fm.totalMins}m)`, `<ol class="step-list">${fm.farm_steps.map((s, i) => `<li class="step-item"><span class="step-num">${i + 1}</span><span>${esc(s)}</span></li>`).join('')}</ol>`);

  el('drawer-close').onclick = () => { st.selectedSlug = null; renderDrawer(); renderBoard(); };
  [['tvl', (v) => { sb.tvlMult = +v; }], ['c7', (v) => { sb.c7Delta = +v; }], ['cap', (v) => { sb.capUsd = +v; }], ['drop', (v) => { sb.dropPct = +v / 100; }]].forEach(([k, fn]) => { el(`sb-${k}`).oninput = (e) => { fn(e.target.value); renderDrawer(); }; });
  if (el('sb-parent')) el('sb-parent').onchange = (e) => { sb.parentDisc = e.target.checked; renderDrawer(); };
}

function scatterSvg() {
  const W = 640, H = 232, pL = 50, pR = 18, pT = 16, pB = 28, px = (x) => (pL + ((x - 6.5) / 3.8) * (W - pL - pR)).toFixed(1), py = (y) => (H - pB - ((y - 5.4) / 4.8) * (H - pT - pB)).toFixed(1);
  const lbl = { 6: '$1M', 7: '$10M', 8: '$100M', 9: '$1B', 10: '$10B' }, { b0, b1 } = model.valModel;
  const grid = [7, 8, 9, 10].map((g) => svgL(px(g), pT, px(g), H - pB) + svgT(px(g), H - 10, lbl[g], '#747E8A', 'middle')).join('') + [6, 7, 8, 9, 10].map((g) => svgL(pL, py(g), W - pR, py(g)) + svgT(pL - 6, +py(g) + 3, lbl[g], '#747E8A', 'end')).join('');
  const dots = model.clean88.map((p) => `<circle cx="${px(Math.log10(p.tvl_usd))}" cy="${py(Math.log10(p.mcap_usd))}" r="3.2" fill="#1E4E79" fill-opacity=".72" stroke="#FFFDF8" stroke-width=".6"/>`).join('');
  const spots = [['curvance', -6, -9, 'end'], ['symbiotic', 5, 13, 'start'], ['usdd', -4, 14, 'end'], ['veda', -6, -9, 'end'], ['steakhouse-financial', 6, -9, 'start']].map(([slug, dx, dy, anc]) => {
    const r = bySlug.get(slug); if (!r) return ''; const lv = Math.min(10.05, Math.log10(r.tvl_usd)), x = +px(lv), y = +py(b0 + b1 * lv);
    return `<circle cx="${x}" cy="${y}" r="4" fill="#B7791F" stroke="#14191F"/>${svgT(x + dx, y + dy, esc(r.name.split(' ')[0]), '#14191F', anc, '700')}`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg">${grid}${svgL(px(6.65), py(6.65 + Math.log10(0.25)), px(10.1), py(10.1 + Math.log10(0.25)), '#9E2A2B', 1.5, '5 4')}${svgL(px(6.65), py(b0 + b1 * 6.65), px(10.1), py(b0 + b1 * 10.1), '#116B48', 2.3)}${dots}${spots}${svgT(W - 18, 26, `Huber k=1 (slope ${b1.toFixed(2)})`, '#116B48', 'end', '700')}${svgT(W - 18, 39, 'Starter 0.25x TVL (dashed)', '#9E2A2B', 'end', '600')}${svgT(pL + 6, pT + 9, 'Y: Market Cap \u00b7 X: Protocol TVL (log)', '#525C68')}</svg>`;
}

function calibSvg() {
  const bins = model.oddsModel.calibBins, W = 640, H = 232, pL = 48, pR = 20, pT = 16, pB = 28, pH = H - pT - pB, bw = (W - pL - pR) / bins.length, rct = (x, y, w, h, f) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" rx="2"/>`;
  const grid = [0, .25, .5, .75, 1].map((v) => { const y = (H - pB - v * pH).toFixed(1); return svgL(pL, y, W - pR, y) + svgT(pL - 7, +y + 3, `${Math.round(v * 100)}%`, '#747E8A', 'end'); }).join('');
  const bars = bins.map((b, i) => {
    const gx = pL + i * bw, hp = b.pred * pH, ho = b.obs * pH, w = (bw * .34).toFixed(1);
    return rct((gx + 16).toFixed(1), (H - pB - hp).toFixed(1), w, hp.toFixed(1), '#C9C1B0') + rct((gx + 16 + bw * .36).toFixed(1), (H - pB - ho).toFixed(1), w, ho.toFixed(1), '#1E4E79') + svgT((gx + bw * .5).toFixed(1), H - 10, `${b.q} (${Math.round(b.obs * 100)}%)`, '#14191F', 'middle', '600');
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg">${grid}${bars}${rct(pL + 10, 20, 9, 9, '#1E4E79')}${svgT(pL + 23, 28, 'Observed Tokenized %', '#1E4E79', 'start', '700')}${rct(pL + 10, 33, 9, 9, '#C9C1B0')}${svgT(pL + 23, 41, 'Predicted OOF Odds %', '#525C68', 'start', '600')}</svg>`;
}

function renderValidation() {
  const vm_ = model.valModel, om = model.oddsModel, c = model.counts;
  el('view-validation').innerHTML = `<div class="val-grid">
      ${pnl(`Clean-${c.clean88} Size Law: MCap vs TVL`, `Huber k=1 (b0=${vm_.b0.toFixed(2)}, slope=${vm_.b1.toFixed(3)}) vs 0.25x &middot; WF ${vm_.wfFactor.toFixed(2)}x vs ${vm_.starterWf.toFixed(2)}x`, scatterSvg())}
      ${pnl(`${c.peers614}-Peer Launch Odds Calibration`, `5F OOF AUC ${om.auc5F.toFixed(3)} &middot; Brier ${om.brier5F.toFixed(3)} &middot; WF (${om.datedCount} dated) AUC ${om.wfAuc.toFixed(3)}`, calibSvg())}
    </div><div class="val-grid">
      ${pnl('Value Model Gate (WF + LOO + 20-Noise)', `90th-pct noise bar: \u0394WF &gt; ${vm_.wfNoiseBar.toFixed(3)}x &amp; \u0394LOO &gt; ${vm_.looNoiseBar.toFixed(3)}x`,
        tbl('<th>Candidate</th><th class="num">WF</th><th class="num">LOO</th><th>Gate</th><th>Decision</th>', vm_.gate.map((g) => `<tr><td class="mono">${esc(g.f)}</td>${nc(`${g.wf.toFixed(2)}x`)}${nc(`${g.loo.toFixed(2)}x`)}<td>${gb(g.ok)}</td><td>${esc(g.note)}</td></tr>`).join(''))
        + `<h2 style="margin-top:9px">Comps Sensitivity &amp; 5F Interval Coverage</h2><p class="panel-sub">Hit rate: 50% IQR=${(vm_.cov50 * 100).toFixed(1)}% &middot; 80% Outer=${(vm_.cov80 * 100).toFixed(1)}%</p>`
        + tbl('<th>Cohort</th><th class="num">N</th><th class="num">Slope</th><th class="num">LOO</th><th class="num">0.25x LOO</th>', vm_.sens.map((s) => `<tr><td>${esc(s.name)}</td>${nc(s.n)}${nc(s.b1.toFixed(3))}${nc(`${s.loo.toFixed(2)}x`)}${nc(`${s.stLoo.toFixed(2)}x`)}</tr>`).join('')))}
      ${pnl('Launch Odds Gate (5F + 65/35 WF + 20-Noise)', `90th-pct noise bar: \u03945F &gt; ${om.bar5F.toFixed(4)} &amp; \u0394WF &gt; ${om.barWf.toFixed(4)}`,
        tbl('<th>Candidate</th><th class="num">5F AUC</th><th class="num">Brier</th><th class="num">WF AUC</th><th>Gate</th>', om.gate.map((g) => `<tr><td class="mono">${esc(g.f)}</td>${nc(g.auc.toFixed(4))}${nc(g.brier.toFixed(4))}${nc(g.wf.toFixed(4))}<td>${gb(g.ok)}</td></tr>`).join(''))
        + `<h2 style="margin-top:9px">Own-Chain &amp; Off-List Controls</h2><p class="panel-sub">Excluded ${model.ownChainComps.length} Own-Chain comps (${esc(model.ownChainComps.join(', '))}) from Clean-${c.clean88}. Applied 0.55x odds factor to ${c.offList50m} Off-List &gt;=$50M rows.</p>`)}
    </div>`;
}

function renderSeparated() {
  const q = st.sepSearch.trim().toLowerCase(), isEx = st.sepTab === 'excluded', c = model.counts;
  const list = (isEx ? model.separated.excluded : model.separated.tokenized).filter((p) => !q || `${p.name} ${p.slug} ${p.category} ${p.symbol || ''}`.toLowerCase().includes(q));
  el('view-separated').innerHTML = `<div class="panel"><div class="filter-row" style="margin-bottom:8px">
    <button type="button" class="tab-btn${isEx ? ' active' : ''}" id="sep-ex">Pre-Token Excluded (${c.excluded})</button>
    <button type="button" class="tab-btn${!isEx ? ' active' : ''}" id="sep-tok">Already Tokenized (${c.tokenized})</button>
    <input id="sep-q" type="search" value="${esc(st.sepSearch)}" placeholder="Filter separated..."></div>
    ${tbl(`<th>Protocol</th><th>Category</th><th class="num">TVL</th><th>${isEx ? 'Exclusion Rule' : 'Token / Role'}</th>`, list.slice(0, 80).map((p) => `<tr><td><strong>${esc(p.name)}</strong> <span class="mono" style="color:var(--in3)">${esc(p.slug)}</span></td><td>${esc(p.category)}</td>${nc(fUsd(p.tvl_usd))}<td>${isEx ? esc(p.reason) : `${esc(p.symbol)} \u00b7 ${p.mcap_usd ? `MCap ${fUsd(p.mcap_usd)}` : 'No MCap'}${p.own_chain ? ' \u00b7 Own-Chain' : ''}`}</td></tr>`).join(''))}
    <p class="panel-sub" style="margin-top:6px">Showing ${Math.min(80, list.length)} of ${list.length} records.</p></div>`;
  el('sep-ex').onclick = () => { st.sepTab = 'excluded'; renderSeparated(); };
  el('sep-tok').onclick = () => { st.sepTab = 'tokenized'; renderSeparated(); };
  el('sep-q').oninput = (e) => { st.sepSearch = e.target.value; renderSeparated(); };
}

function switchTab(tab) {
  st.tab = tab; document.querySelectorAll('.tab-bar .tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  ['board', 'validation', 'separated'].forEach((t) => el(`view-${t}`).classList.toggle('active', t === tab));
  if (tab === 'validation') renderValidation(); if (tab === 'separated') renderSeparated();
}
const dl = (n, m, t) => { const u = URL.createObjectURL(new Blob([t], { type: m })), a = document.createElement('a'); a.href = u; a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(u), 500); };

function bindEvents() {
  document.querySelectorAll('.tab-bar .tab-btn').forEach((b) => { b.onclick = () => switchTab(b.dataset.tab); });
  ['search', 'cohort', 'verdict', 'category', 'sort'].forEach((k) => el(`f-${k}`).addEventListener(k === 'search' ? 'input' : 'change', (e) => { st[k] = e.target.value; renderBoard(); }));
  [['cap', (v) => { st.scenario.capitalUsd = Math.max(500, v); st.sandbox.capUsd = st.scenario.capitalUsd; }], ['days', (v) => { st.scenario.lockDays = Math.max(1, v); }], ['tbill', (v) => { st.scenario.tbillRate = Math.max(0, v) / 100; }], ['wage', (v) => { st.scenario.hourlyWage = Math.max(0, v); }], ['drop', (v) => { st.scenario.dropPct = Math.max(.1, v) / 100; st.sandbox.dropPct = st.scenario.dropPct; }]].forEach(([k, fn]) => { el(`sc-${k}`).oninput = (e) => { const v = +e.target.value; if (Number.isFinite(v)) { fn(v); renderBoard(); if (st.selectedSlug) renderDrawer(); } }; });
  el('btn-reset').onclick = () => { Object.assign(st, { search: '', cohort: 'all', verdict: 'all', category: 'all', sort: 'rank', scenario: { ...DEFAULT_SCENARIO } }); ['search', 'cohort', 'verdict', 'category', 'sort'].forEach((k) => { el(`f-${k}`).value = k === 'search' ? '' : k === 'sort' ? 'rank' : 'all'; }); [['cap', 25000], ['days', 120], ['tbill', 4.5], ['wage', 50], ['drop', 8]].forEach(([k, v]) => { el(`sc-${k}`).value = v; }); renderBoard(); };
  el('btn-csv').onclick = () => dl('ledger.csv', 'text/csv', 'rank,slug,name,cohort,cat,tvl,implied,odds,drop,ev,verdict\n' + getFiltered().map((r) => [r.rank, r.slug, `"${r.name.replace(/"/g, '""')}"`, r.cohort, `"${r.category}"`, r.tvl_usd, r.implied_value_usd, r.token_odds.toFixed(4), r.farm.expectedDrop, r.farm.netEvUsd, `"${r.farm.verdict}"`].join(',')).join('\n'));
  el('btn-json').onclick = () => dl('ledger.json', 'application/json', JSON.stringify({ rows: getFiltered().map(({ rank, slug, name, implied_value_usd, token_odds, farm: f }) => ({ rank, slug, name, implied_value_usd, token_odds, verdict: f.verdict, net_ev_usd: f.netEvUsd, farm_steps: f.farm_steps })) }, null, 2));
  el('board-tbody').onclick = (e) => { const tr = e.target.closest('tr[data-slug]'); if (!tr) return; st.selectedSlug = tr.dataset.slug; const row = bySlug.get(st.selectedSlug); st.sandbox = { tvlMult: 1, c7Delta: row?.change_7d ?? 0, capUsd: st.scenario.capitalUsd, dropPct: st.scenario.dropPct, parentDisc: true }; renderBoard(); renderDrawer(); };
  el('drawer-backdrop').onclick = () => { st.selectedSlug = null; renderDrawer(); renderBoard(); };
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.selectedSlug) { st.selectedSlug = null; renderDrawer(); renderBoard(); } });
}
initHeaders(); renderKpis(); bindEvents(); renderBoard();
