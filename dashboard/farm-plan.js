/** Token Launch Ledger — Institutional Farming Economics & Playbook Generator. */
export const DEFAULT_SCENARIO = { capitalUsd: 25000, lockDays: 120, tbillRate: 0.045, hourlyWage: 50, dropPct: 0.08 };
const GAS = { Ethereum: [7.5, 14], Bitcoin: [6, 12], Tron: [1.8, 4.5], Binance: [.45, 2.5], Arbitrum: [.35, 2], Optimism: [.3, 2], Base: [.25, 1.8], Polygon: [.2, 2.2], Avalanche: [.5, 2.4], Solana: [.08, 1.5], Sui: [.1, 1.8], Monad: [.15, 1.9], 'Hyperliquid L1': [.12, 1.6], Ink: [.2, 2], Berachain: [.22, 2.1], Unichain: [.18, 1.9], Sonic: [.14, 1.8], Flare: [.18, 2.2], 'Plume Mainnet': [.25, 2.4], Plasma: [.16, 2], Arc: [.22, 2.2], Katana: [.2, 2.1], Stacks: [.4, 3], Stellar: [.06, 2.2], Bittensor: [.3, 3.2] };
const APY = { 'Basis Trading': .052, RWA: .043, Yield: .04, 'Onchain Capital Allocator': .039, 'Yield Aggregator': .038, 'Risk Curators': .035, Lending: .034, 'Leveraged Farming': .033, 'Staking Pool': .031, 'Liquidity Manager': .029, 'Collateral Markets': .028, Farm: .03, CDP: .025, 'CDP Manager': .027, Restaking: .026, Dexs: .022, Derivatives: .02, 'OTC Marketplace': .024, 'Cross Chain Bridge': .016, 'Stablecoin Wrapper': .036, Chain: .012, 'Prediction Market': .006 };
const ACT = { Lending: 'Supply collateral with 45% LTV borrow loop on', 'Risk Curators': 'Allocate stable/LST liquidity to primary vault on', 'Onchain Capital Allocator': 'Deposit base assets into epoch allocator on', RWA: 'Mint yield-bearing treasury tranches on', 'Collateral Markets': 'Stake restaked collateral into curator vaults on', 'Basis Trading': 'Mint delta-neutral shares in funding pool on', Dexs: 'Seed tight +/-4% stable/bluechip LP on', Derivatives: 'Post margin and run maker limit orders on', Yield: 'Lock principal in fixed-maturity points pool on', 'Yield Aggregator': 'Deposit into auto-compounding epoch vault on', CDP: 'Lock collateral >210% and mint stablecoins on', 'CDP Manager': 'Open automated CDP protection vault on', Restaking: 'Delegate LST receipts to active operators via', Chain: 'Bridge gas and deploy native LP + lending on', 'Prediction Market': 'Quote two-sided limit liquidity in' };
const usd = (n) => `$${Math.abs(n).toFixed(2)}`;

/** Evaluate airdrop EV, gas/slippage, net T-bill carry, wage, verdict & 5-6 steps. */
export function evaluateFarmPlan(row, scenario = DEFAULT_SCENARIO) {
  const cap = scenario.capitalUsd ?? 25000, days = scenario.lockDays ?? 120, tbill = scenario.tbillRate ?? .045, wage = scenario.hourlyWage ?? 50, alpha = scenario.dropPct ?? .08;
  const ch1 = row.chains[0] || 'Ethereum', ch2 = row.chains[1] || null, [tx, slip] = GAS[ch1] || [.65, 2.8], baseApy = APY[row.category] ?? .02;
  const expectedDrop = Math.round(row.implied_value_usd * alpha * (cap / Math.max(1, row.tvl_usd))), netCarryUsd = Math.round(Math.max(0, tbill - baseApy) * cap * (days / 365));
  const cx = ['Derivatives', 'Dexs', 'CDP', 'CDP Manager', 'Leveraged Farming', 'Basis Trading'].includes(row.category);
  const t1 = ch1 === 'Ethereum' ? 8 : 10, c1 = +(tx * 1.1 + slip * .45).toFixed(2), t2 = 6, c2 = +(tx * .85).toFixed(2), t3 = cx ? 18 : 13, c3 = +(tx * (cx ? 1.8 : 1.3) + slip * .55).toFixed(2), t4 = cx ? 14 : 10, c4 = +(tx * (cx ? 1.4 : .9)).toFixed(2), t5 = ch2 ? 10 : 0, c5 = ch2 ? +(((GAS[ch2]?.[0] ?? .5) * 1.2) + .9).toFixed(2) : 0, t6 = 11, c6 = +(tx * 1.35 + slip * .35).toFixed(2);
  const capFmt = cap.toLocaleString('en-US'), verb = ACT[row.category] || 'Deposit whitelisted collateral into primary pool on';
  const farm_steps = [
    `Bridge & fund wallet on ${ch1} with ${capFmt} USDC/ETH buffer (${usd(c1)}, ${t1}m).`,
    `Verify ${row.name} contracts and cap approvals to ${capFmt} on ${ch1} (${usd(c2)}, ${t2}m).`,
    `${verb} ${row.name} (${ch1}) for ${days}d epoch accrual (${usd(c3)}, ${t3}m).`,
    `Track ${days}d lockup health, confirm points snapshot, rebalance mid-cycle (${usd(c4)}, ${t4}m).`,
  ];
  if (ch2) farm_steps.push(`Deploy 20% secondary leg on ${ch2} for multi-chain credit on ${row.name} (${usd(c5)}, ${t5}m).`);
  farm_steps.push(`Unwind after day ${days}, claim receipts, revoke approvals on ${ch1} (${usd(c6)}, ${t6}m).`);
  const totalMins = t1 + t2 + t3 + t4 + t5 + t6, totalHours = totalMins / 60, gasSlipUsd = Math.round(c1 + c2 + c3 + c4 + c5 + c6), wageUsd = Math.round(totalHours * wage);
  const totalCostUsd = gasSlipUsd + netCarryUsd + wageUsd, netEvUsd = expectedDrop - totalCostUsd, netPerHour = totalHours > 0 ? Math.round(netEvUsd / totalHours) : 0;
  let verdict = 'Yield + Opt', verdictTone = 'amber';
  if (netEvUsd > 0 && netPerHour >= 35) { verdict = 'Farm · High EV'; verdictTone = 'emerald'; }
  else if (expectedDrop < gasSlipUsd * 1.5 && gasSlipUsd >= 15) { verdict = 'Skip · Cost Heavy'; verdictTone = 'crimson'; }
  else if (netEvUsd < -25 || netPerHour < -20) { verdict = 'Skip · Diluted'; verdictTone = 'crimson'; }
  return { primaryChain: ch1, baseApy, expectedDrop, gasSlipUsd, netCarryUsd, wageUsd, totalCostUsd, netEvUsd, netPerHour, totalMins, totalHours, verdict, verdictTone, farm_steps };
}
