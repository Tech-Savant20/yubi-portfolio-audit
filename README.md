# Portfolio Audit

**Yubi Engineering Campus Challenge · Problem 5 — Autonomous Portfolio Management System**

Portfolio Audit simulates 504 trading sessions for 50 client accounts. It separates portfolio proposals from execution, applies each account's mandate before committing a trade, and records an audit trail that shows what passed, what was rejected, and what changed in the ledger.

[Live demo](https://yubi-portfolio-audit.vercel.app/) · [Frozen evaluation revision](https://github.com/Tech-Savant20/yubi-portfolio-audit/tree/b4cfc5da61f230244c9a7265769b62da17bc3bdd) · [Technical submission](./SUBMISSION.md)

## Quick start

Use Node.js **26.13.0**. The evaluation runs on the Node standard library with no dependency installation.

```sh
git clone https://github.com/Tech-Savant20/yubi-portfolio-audit.git
cd yubi-portfolio-audit
git checkout --detach b4cfc5da61f230244c9a7265769b62da17bc3bdd
node src/cli.mjs --scenario adversarial --seed 42 --format json
```

Expected result for that command:

```json
{"scenario":"adversarial","seed":42,"count":50,"sessions":504,"committed":1180,"rejected":2,"executedViolations":0,"passiveMarks":0}
```

The CLI accepts `baseline`, `crash`, or `adversarial` for `--scenario`, a seed from 0 to 4,294,967,295, and `text` or `json` for `--format`. Exit code `0` indicates a completed run with no executed violations, `1` an invariant failure, and `2` invalid arguments.

## Walk through the audit

Open the [live demo](https://yubi-portfolio-audit.vercel.app/) for a browser-based replay. To run the console from your checkout, enter `node src/server.mjs` and open the loopback URL printed in your terminal. It defaults to `http://127.0.0.1:8787/`. Set the `PORT` environment variable if the port is already in use.

1. Start on **Adversarial**, seed **42**, Client **1**. Expand the session 2 `CASH_FLOOR` rejection. The pre- and post-decision cash, holdings, and ledger version match.
2. Switch the timeline filter to **All events** and find the session 1 close approval for the same batch. At the next open, the gap changed the projected cash balance and the batch failed revalidation.
3. Expand the session 3 `INELIGIBLE` rejection to see the separate eligibility check.
4. Run **Market crash** with seed **42**. Select Client **2** and **Passive exceptions** to see market-driven mandate drift. Switch back to **All events** to trace remediation.

The hosted demo runs the same deterministic engine in the browser. The frozen revision is the source for the CLI, tests, benchmark, and local HTTP API.

## How the simulation works

```text
Seeded close → account proposal → close policy check
                                      ↓
                              next opening mark
                                      ↓
                              opening policy check
                                ↙            ↘
                    reject and record      commit and reconcile
```

- **Inputs.** The generator produces opening and closing marks for four synthetic funds across 504 sessions. Fifty independent accounts use three equity targets and risk-tier mandates.
- **Proposals.** Account agents evaluate allocation drift at the close and rebalance on a 21-session schedule or when drift exceeds the threshold. Orders use whole shares, and money is represented in integer cents.
- **Policy.** Close screening and next-open revalidation enforce asset eligibility, cash and position limits, account version, and opening execution costs. A batch posts fills and balances atomically. A separate reconciliation recomputes each committed fill and its effect on cash and holdings.
- **Passive drift.** A market move can put existing holdings outside their limits between trades. The audit counts these observations separately from executed violations and records subsequent remediation.

## Reproduce the checks

```sh
node --test tests/engine.test.mjs
node src/benchmark.mjs
```

The tests cover mandate boundaries, transaction costs, reproducibility, next-open execution, passive drift, and both adversarial rejections. These are the seed-42 scenario results:

| Scenario | Committed batches | Rejected batches | Executed violations | Passive exception marks |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 1,183 | 0 | 0 | 0 |
| Market crash | 1,263 | 0 | 0 | 99 |
| Adversarial | 1,180 | 2 | 0 | 0 |

The [benchmark harness](./src/benchmark.mjs) compares 50 and 500 accounts. [SUBMISSION.md](./SUBMISSION.md) records the measurement environment, latency percentiles, and scaling trade-offs.

### Docker

```sh
docker build -t yubi-portfolio .
docker run --rm yubi-portfolio --scenario adversarial --seed 42 --format json
```

The image pins the Node base by digest. The cached Docker build and run took about 1.8 seconds in verification. The first build with an image download took 3 minutes 44 seconds. The documented timed evaluation uses the native CLI, which took 79–85 ms including startup.

## Repository map

| Path | Purpose |
| --- | --- |
| [src/engine.mjs](./src/engine.mjs) | Market generation, account agents, policy, execution, and reconciliation |
| [src/cli.mjs](./src/cli.mjs) | One-command evaluation |
| [src/server.mjs](./src/server.mjs) and [public/](./public/) | Local HTTP API and audit console |
| [tests/engine.test.mjs](./tests/engine.test.mjs) | Invariant and adversarial tests |
| [SUBMISSION.md](./SUBMISSION.md) | Technical report and AI assistance audit |

The local API creates a simulation with `POST /api/runs` using JSON fields `scenario` and `seed`. Read an account's history, positions, and decisions with `GET /api/runs/{id}/accounts/{accountId}`. The local server retains the five newest runs in memory.
