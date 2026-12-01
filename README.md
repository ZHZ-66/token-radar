# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ZHZ-66/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ZHZ-66/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Build the best token launch radar: ranks 200 pre-token protocols by implied value, calibrated per category from the snapshot's own live-token protocols, with an eight-step farm plan and a costed verdict for each and a sortable, filterable dashboard. Launch odds come from the snapshot's own record (the share of protocols that already has a token, by age band); expected value is implied value times those odds. The model tests itself on two held-out splits against a flat multiple and a placebo, and the dashboard prints the results. All 758 protocols in the snapshot are accounted for in the ledger.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=skhng16s&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
