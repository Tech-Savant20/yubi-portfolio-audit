import assert from 'node:assert/strict';
import { test } from 'node:test';
import { account, evaluate, scenarios, simulate, violations } from '../src/engine.mjs';

for (const scenario of scenarios) {
  test(`${scenario}: every committed fill reconciles`, () => {
    const { summary, accounts } = simulate({ scenario });
    assert.equal(summary.executedViolations, 0);
    assert.equal(accounts.length, 50);
    assert.ok(summary.committed > 0);
    if (scenario === 'crash') assert.ok(summary.passiveMarks > 0);
    for (const { history, events } of accounts) {
      assert.equal(history.length, 504);
      for (const event of events) {
        if (event.stage === 'COMMIT') {
          assert.equal(event.day, event.batch.day + 1);
          assert.equal(event.after.version, event.before.version + 1);
          assert.deepEqual(violations(event.after, event.prices), []);
        }
        if (event.stage.endsWith('REJECT')) assert.deepEqual(event.before, event.after);
      }
    }
  });
}

test('adversarial audit records close approval and both rejections', () => {
  const options = { scenario: 'adversarial', seed: 7 };
  const run = simulate(options);
  assert.deepEqual(run, simulate(options));
  const { events } = run.accounts[0];
  const approval = events.find(e => e.day === 0 && e.stage === 'CLOSE_APPROVE');
  const gap = events.find(e => e.stage === 'OPEN_REJECT' && e.rule === 'CASH_FLOOR');
  assert.equal(gap.batch.id, approval.batch.id);
  assert.ok(events.some(e => e.stage === 'CLOSE_REJECT' && e.rule === 'INELIGIBLE'));
});

test('policy checks exact boundaries and fails closed', () => {
  const prices = [100, 100, 100, 100];
  const state = { ...account(0), cash: 500, held: [30, 0, 60, 5] };
  assert.deepEqual(violations(state, prices), []);
  assert.deepEqual(violations({ ...state, cash: 499 }, prices), ['CASH_FLOOR', 'EQUITY_CAP', 'POSITION_CAP']);
  const gate = (lots, version = 0) => evaluate(state, { lots, version }, prices).rule;
  assert.equal(gate([0, 1, 0, 0]), 'INELIGIBLE');
  assert.equal(gate([-31, 0, 0, 0]), 'SHORT_POSITION');
  assert.equal(gate([0, 0, 100, 0]), 'INSUFFICIENT_CASH');
  assert.equal(gate([0, 0, 0, 1.5]), 'INVALID_LOTS');
  assert.equal(gate([0, 0, 0, 1], 9), 'STALE_VERSION');
});

test('slippage and fees are charged in integer cents', () => {
  const result = evaluate(account(0), { version: 0, lots: [1, 0, 0, 0] }, [10_000, 1, 1, 1]);
  assert.equal(result.rule, 'PASS');
  assert.deepEqual(result.fills, [{ i: 0, qty: 1, price: 10_005, fee: 2 }]);
  assert.equal(result.next.cash, 9_989_993);
});

test('passive equity drift is detected and a sell restores compliance', () => {
  const state = { ...account(0), cash: 2000, held: [40, 0, 30, 20] };
  const prices = [120, 100, 100, 100];
  assert.deepEqual(violations(state, prices), ['EQUITY_CAP']);
  const result = evaluate(state, { version: 0, lots: [-12, 0, 0, 0] }, prices);
  assert.equal(result.rule, 'PASS');
  assert.deepEqual(violations(result.next, prices), []);
});
