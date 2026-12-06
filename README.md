# Portfolio Audit

Yubi Engineering Campus Challenge · Problem 5

## Run the evaluation

With Node.js 26.13.0, run the one-command evaluation from the project directory. The project uses Node's standard library and needs no installation or compilation.

```sh
node src/cli.mjs --scenario adversarial --seed 42 --format json
```

Use `baseline`, `crash`, or `adversarial`. Omit `--format json` for text. Exit status 1 signals an executed invariant failure and 2 signals invalid arguments.

```sh
docker build -t yubi-portfolio .
docker run --rm yubi-portfolio --scenario adversarial --seed 42
```

The verified cached Docker build and run took 1.8 seconds. A cold build took 3 minutes 44 seconds on the verification machine, including the first base-image download. Use the native command above for the timed evaluation.

```sh
node --test tests/engine.test.mjs
node src/benchmark.mjs
```

## Explore the ledger

Run `node src/server.mjs` and open the loopback URL printed by the server. The default port is 8787. Set `PORT` to use another port. The console starts with the adversarial replay on client 1. Choose **All events** to see the matching close approval and next-open rejection. Select **Passive exceptions** to inspect marked mandate drift when a scenario produces it.

If port 8787 is in use, run this in PowerShell:

```powershell
$env:PORT = '8795'
node src/server.mjs
```

The market-crash scenario includes a sharp rebound that can push existing holdings outside their mandate before the agents can rebalance. Passive exception marks count observations rather than unique accounts or executed violations.

The seeded market publishes an opening mark followed by a closing mark for each of 504 sessions. Account agents generate proposals from the close. The engine screens the expected post-trade state, holds one pending batch per account, and revalidates at the next open against the current ledger version. An accepted batch posts cash, positions, and fills together. Every commit gets a separate fill-to-ledger reconciliation.

The local API accepts `POST /api/runs` with JSON containing `scenario` and `seed`. It returns the run ID and summary. `GET /api/runs/{id}/accounts/{accountId}` returns the account state, close-equity series, and events. The five newest runs live in memory. Money is represented in integer cents and positions use whole shares.

## Live defense

1. Open the default adversarial run on Client 1. Expand the session 2 cash-floor rejection and check that cash, holdings, and the ledger version match before and after the decision.
2. Switch to **All events** to find the approval for the same batch at the session 1 close. Expand the session 3 ineligible purchase to show the separate eligibility check.
3. Run **Market crash** with seed 42. Switch to Client 2 and **Passive exceptions** to see how market marks can put existing positions outside their mandate. Return to **All events** to trace remediation.
4. Run the test and benchmark commands to reproduce the invariant checks and the 50-account and 500-account performance measurements.
