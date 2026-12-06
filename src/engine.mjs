export const scenarios = ['baseline', 'crash', 'adversarial'];
export const symbols = ['EQ-A', 'EQ-B', 'BD-A', 'BD-B'];
const days = 504;

export function account(index) {
  const tier = index % 3;
  return { id: index + 1, tier, equityCap: 3000 + tier * 2000,
    cash: 10_000_000 + index * 5000, held: [0, 0, 0, 0], version: 0 };
}

export function value(state, prices) {
  return state.cash + state.held.reduce((total, qty, i) => total + qty * prices[i], 0);
}

export function violations(state, prices) {
  const total = value(state, prices);
  const positions = state.held.map((qty, i) => qty * prices[i] * 10_000);
  const codes = [];
  if (state.cash * 10_000 < total * 500) codes.push('CASH_FLOOR');
  if (positions[0] + positions[1] > total * state.equityCap) codes.push('EQUITY_CAP');
  if (positions.some(position => position > total * 6000)) codes.push('POSITION_CAP');
  if (state.tier === 0 && state.held[1] !== 0) codes.push('INELIGIBLE');
  return codes;
}

export function evaluate(state, batch, prices) {
  if (batch.version !== state.version) return { rule: 'STALE_VERSION' };
  const { lots } = batch;
  if (!Array.isArray(lots) || lots.length !== 4 ||
      [...lots].some(qty => !Number.isSafeInteger(qty) || Math.abs(qty) > 1_000_000) ||
      !lots.some(Boolean)) return { rule: 'INVALID_LOTS' };
  if (state.tier === 0 && lots[1] > 0) return { rule: 'INELIGIBLE' };
  const held = state.held.map((qty, i) => qty + lots[i]);
  if (held.some(qty => qty < 0)) return { rule: 'SHORT_POSITION' };
  const fills = [];
  for (const [i, qty] of lots.entries()) {
    if (!qty) continue;
    const slip = Math.round(prices[i] * 5 / 10_000);
    const price = prices[i] + Math.sign(qty) * slip;
    const fee = Math.round(Math.abs(qty) * price * 2 / 10_000);
    fills.push({ i, qty, price, fee });
  }
  const cash = fills.reduce((balance, fill) => balance - fill.qty * fill.price - fill.fee, state.cash);
  if (cash < 0) return { rule: 'INSUFFICIENT_CASH' };
  const next = { ...state, cash, held, version: state.version + 1 };
  return { rule: violations(next, prices)[0] ?? 'PASS', next, fills };
}

function proposal(state, prices, day, drift) {
  const equity = 2000 + state.tier * 2000;
  const bond = (9000 - equity) / 2;
  const targets = state.tier === 0 ? [equity, 0, bond, bond] : [equity / 2, equity / 2, bond, bond];
  const total = value(state, prices);
  const due = targets.some((weight, i) =>
    Math.abs(state.held[i] * prices[i] * 10_000 - total * weight) >= total * 500);
  if (!due && !drift && day % 21 !== 0) return null;
  return targets.map((weight, i) => Math.floor(total * weight / (10_000 * prices[i])) - state.held[i]);
}

function* market(seed, scenario) {
  let random = seed >>> 0;
  const move = (prices, amplitude) => prices.map((price, i) => {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const shock = (random / 4294967296 - 0.49) * amplitude * (i < 2 ? 1 : 0.3);
    return Math.max(100, Math.round(price * (1 + shock)));
  });
  let close = [10_000, 12_000, 9_000, 11_000];
  for (let day = 0; day < days; day++) {
    const open = move(close, 0.008);
    if (scenario === 'adversarial' && day === 1) open[2] = Math.round(close[2] * 1.12);
    if (scenario === 'crash' && day === 170) {
      open[0] = Math.round(open[0] * 0.72);
      open[1] = Math.round(open[1] * 0.68);
    }
    if (scenario === 'crash' && day === 177) {
      open[0] = Math.round(open[0] * 1.9);
      open[1] = Math.round(open[1] * 1.9);
    }
    close = move(open, 0.02);
    yield { day, open, close };
  }
}

// Reconcile fills independently from the order gate and compare the posted balances.
function reconcile(before, after, fills, open) {
  const expected = [...before.held];
  let cash = before.cash;
  for (const { i, qty, price, fee } of fills) {
    if (price !== open[i] + Math.sign(qty) * Math.floor((open[i] * 5 + 5000) / 10_000) ||
        fee !== Math.floor((Math.abs(qty) * price * 2 + 5000) / 10_000) ||
        (before.tier === 0 && i === 1 && qty > 0)) return false;
    expected[i] += qty;
    cash -= price * qty + fee;
  }
  return cash >= 0 && cash === after.cash && after.version === before.version + 1 &&
    expected.every((qty, i) => qty >= 0 && qty === after.held[i]) &&
    violations(after, open).length === 0;
}

export function simulate({ scenario = 'baseline', seed = 42, count = 50 } = {}) {
  if (!scenarios.includes(scenario) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
      !Number.isInteger(count) || count < 1 || count > 500) throw new RangeError('Invalid simulation options');
  const accounts = Array.from({ length: count }, (_, i) => ({
    state: account(i), pending: null, history: [], events: [], driftSince: null, lastBatch: -1
  }));
  const summary = { scenario, seed, count, sessions: days, committed: 0, rejected: 0,
    executedViolations: 0, passiveMarks: 0 };
  for (const { day, open, close } of market(seed, scenario)) {
    for (const entry of accounts) {
      function log(stage, rule, batch, before, after, prices, extra = {}) {
        entry.events.push({ day, accountId: before.id, stage, rule, batch, before, after, prices, ...extra });
      }
      function mark(stage, prices) {
        const codes = violations(entry.state, prices);
        if (codes.length) {
          entry.driftSince ??= day;
          summary.passiveMarks++;
          log(stage, codes[0], null, entry.state, entry.state, prices,
            { codes, age: day - entry.driftSince });
        } else {
          entry.driftSince = null;
        }
      }
      mark('OPEN_MARK', open);
      const batch = entry.pending;
      entry.pending = null;
      if (batch) {
        const before = entry.state;
        const result = batch.day <= entry.lastBatch ? { rule: 'DUPLICATE_BATCH' } : evaluate(before, batch, open);
        entry.lastBatch = Math.max(entry.lastBatch, batch.day);
        if (result.rule === 'PASS') {
          entry.state = result.next;
          summary.committed++;
          if (!reconcile(before, entry.state, result.fills, open)) summary.executedViolations++;
          log('COMMIT', 'PASS', batch, before, entry.state, open, { fills: result.fills });
        } else {
          summary.rejected++;
          log('OPEN_REJECT', result.rule, batch, before, before, open);
        }
      }
      mark('CLOSE_MARK', close);
      const before = entry.state;
      entry.history.push(value(before, close));
      if (day === days - 1) continue;
      let lots = proposal(before, close, day, entry.driftSince !== null);
      if (scenario === 'adversarial' && before.id === 1) {
        if (day === 0) lots = [0, 0, Math.floor(before.cash * 0.55 / close[2]),
          Math.floor(before.cash * 0.35 / close[3])];
        if (day === 2) lots = [0, 1, 0, 0];
      }
      if (!lots?.some(Boolean)) continue;
      const proposed = { id: `${before.id}-${day}`, day, version: before.version, lots };
      const result = evaluate(before, proposed, close);
      if (result.rule === 'PASS') {
        entry.pending = proposed;
        log('CLOSE_APPROVE', 'PASS', proposed, before, before, close);
      } else {
        summary.rejected++;
        log('CLOSE_REJECT', result.rule, proposed, before, before, close);
      }
    }
  }
  return { summary, accounts: accounts.map(({ state, history, events }) => ({ state, history, events })) };
}
