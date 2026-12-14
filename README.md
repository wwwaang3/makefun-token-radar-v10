[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/wwwaang3/makefun-token-radar-v10/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/wwwaang3/makefun-token-radar-v10/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Launch Ledger (`token-radar-01`)

Institutional pre-token protocol valuation, launch-probability scoring, and all-in capital-allocation ledger built on the sealed DefiLlama snapshot (`2026-11-14`, `758` protocols, `$50M` watchlist floor).

Competition: https://make.fun/bounty/token-radar-01

## Methodology

- **758 / 758 Structural Partition**: Reconciles all `758` snapshot records into `198` Clean Pre-Token Ranked (`40` Watchlist + `20` Off-List `>=$50M` Parent-Linked + `138` Early `<$50M`), `144` Never-Ranked Pre-Token Excluded (wrapped, staked, bridged, versioned, CEX wrappers), and `416` Already-Tokenized (`128` Priced with `mcap_usd > 0`, `288` Ticker/Gecko-Only).
- **Clean-88 Huber `k=1` Value Curve**: Excludes `36` derivative/wrapped/bridge comps and `4` structurally identified Own-Chain protocols from `128` priced peers (`88` Clean Non-Own-Chain Comps). Fits weighted Huber IRLS (`delta = 1.345`) on `log10(tvl_usd)` after an honest Dual Walk-Forward + Leave-One-Out + 20-Column Gaussian Noise Gate rejects noisy secondary features, cutting chronological WF error dramatically versus the `0.25x TVL` baseline.
- **200-Draw Bootstrap Intervals**: Generates empirical `[P10, P25, P50, P75, P90]` valuation intervals and `[rankBest, rankWorst]` bounds, audited out-of-sample across 5 folds (`~49%` IQR / `~78%` outer empirical coverage).
- **614-Peer L2 Launch Odds**: Fits L2 Logistic Regression across `614` non-excluded peers (`416` tokenized + `198` clean pre-token) gated sequentially by 5-fold stratified OOF, 65/35 chronological walk-forward, and a 20-column random noise bar (`age`, `miss_age`, `cat_eb`, `lg_tvl`, `c7` kept; `lg_ch`, `ch_eb` rejected), plus a transparent `0.55x` parent-linked discount on off-list `>=$50M` sub-products.
- **All-In Farm Economics**: Scores every protocol under adjustable capital (`$25,000`), lockup (`120d`), T-bill hurdle (`4.5%` net of category base APY), farmer wage (`$50/hr`), and community drop (`8%`), generating concrete 5-6 step chain- and category-tailored playbooks with per-step dollar costs and durations.

## Run

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```
