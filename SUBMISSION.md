# Problem 5 — Autonomous Portfolio Management System

| Submission field | Value |
| --- | --- |
| Candidate name | Abhyuday Tomar |
| Institution and roll identifier | VIT Bhopal · 23BCE11727 |
| GitHub repository | https://github.com/Tech-Savant20/yubi-portfolio-audit |
| Target commit hash | The frozen revision is supplied to the coordinator with the repository link.(b4cfc5da61f230244c9a7265769b62da17bc3bdd) |

## 1. Problem definition

Simulate two trading years for 50 client accounts and demonstrate that autonomous allocation proposals cannot write unsuitable trades into the ledger. Each account has its own mandate and independent portfolio state.

## 2. Solution approach

Run a seeded scenario, select a client, and follow a batch from the closing signal to the next opening mark. The adversarial scenario deliberately submits one ineligible purchase and reprices a previously approved batch below the required cash floor. Opening validation can reject a batch that was viable at the prior close.

## 3. User interface

The local audit console opens on the adversarial scenario. Reviewers can change the seed and scenario and inspect equity, holdings, marks, fills, rejections, and before-and-after ledger balances by account.

## 4. System architecture

A seeded market generator produces 504 opening and closing observations. The 50 agents use three equity targets and propose whole-share trades every 21 sessions or on allocation drift. Cash floors, eligibility, risk-tier equity limits, and concentration caps are enforced by the ledger's policy gate. Post-trade checks compare integer-cent values and basis-point thresholds by cross multiplication. Fills apply five basis points of adverse slippage and two basis points of fees.

The deterministic event loop processes accounts in ID order. One pending batch per account carries the expected ledger version and ID. The opening decision commits the entire batch or records a rejection with identical before and after states. A separate reconciliation recomputes fees and balances from fills.

## 5. Invariants and edge conditions

Executed batches preserve nonnegative cash and holdings, eligibility, exposure limits, and cash floors. A stale version or duplicate batch cannot commit. Passive exceptions are counted at each observed noncompliant mark and trigger rebalancing. Remediation commits only if the entire resulting portfolio passes the mandate. Tests cover exact thresholds, rounding, deterministic replay, next-day execution, and both adversarial rejections.

## 6. Empirical benchmarks

Windows, Intel i7-13650HX, Node.js 26.13.0. Seed 42, adversarial scenario, five warmups and 25 measured runs per size.

| Accounts | p50 | p95 | Account-sessions/sec at p50 | Peak sampled heap |
| ---: | ---: | ---: | ---: | ---: |
| 50 | 6.1 ms | 12.5 ms | 4.14 million | 60.8 MiB |
| 500 | 54.8 ms | 75.9 ms | 4.60 million | 104.2 MiB |

The native CLI completed in 79–85 ms including process startup. Docker matched the native JSON output. Cached build and execution took 1.8 seconds. The first build with a base-image download took 224 seconds. Heap figures are sampled after each run and include allocations awaiting garbage collection.

## 7. Trade-offs and scalability

Daily atomic batches simplify reconciliation and exclude partial fills. The 10× workload increased median runtime about ninefold. Account-by-session processing and retention of per-account equity points and audit snapshots grow with account count. A next iteration would profile gate and serialization costs, partition accounts across workers, and stream older audit events to disk.

## 8. AI assistance audit

OpenAI Codex assisted implementation, test creation, and documentation. An initial AI-generated fixture used an 18% jump on a fund representing 55% of account equity. That consumed almost the entire starting cash cushion before other price movements and could exercise insufficient cash instead of the intended cash-floor rule. The opening gap was reduced to 12%, and a regression test now checks the explicit cash-floor rejection and its link to the prior approval.
