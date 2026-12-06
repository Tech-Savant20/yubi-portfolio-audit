const get = id => document.getElementById(id);
const money = cents => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(cents / 100);
const funds = ['EQ-A', 'EQ-B', 'BD-A', 'BD-B'];
let run;
let detail;

function element(tag, content) {
  const node = document.createElement(tag);
  node.textContent = content;
  return node;
}

function pairs(parent, values) {
  parent.replaceChildren(...values.map(([label, value]) => {
    const group = document.createElement('div');
    group.append(element('dt', label), element('dd', value));
    return group;
  }));
}

async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function decisions() {
  if (!detail) return;
  const mode = get('filter').value.toUpperCase();
  const entries = detail.events.filter(event => mode === 'ALL' || event.stage.includes(mode));
  get('events').replaceChildren(...entries.map(event => {
    const row = document.createElement('details');
    const { before, after, batch, fills, age } = event;
    row.append(element('summary', `Session ${event.day + 1} · ${event.stage.replaceAll('_', ' ')} · ${event.rule}`));
    if (event.stage === 'OPEN_REJECT') {
      const approval = detail.events.find(candidate =>
        candidate.stage === 'CLOSE_APPROVE' && candidate.batch.id === batch.id);
      if (approval) row.append(element('p', `Approved at session ${approval.day + 1} close · Opening check rejected the batch`));
    }
    row.append(element('p', `Ledger v${before.version} → v${after.version} · Cash ${money(before.cash)} → ${money(after.cash)}`));
    if (batch) row.append(element('p', `Batch ${batch.id} · Lots ${batch.lots.map((qty, i) => `${funds[i]} ${qty}`).join(' / ')}`));
    row.append(element('p', `Holdings ${before.held.join(' / ')} → ${after.held.join(' / ')} · Marks ${event.prices.map(money).join(' / ')}`));
    if (fills) row.append(element('p', fills.map(fill =>
      `${funds[fill.i]} × ${fill.qty} at ${money(fill.price)}, fee ${money(fill.fee)}`).join(' · ')));
    if (age !== undefined) row.append(element('p', `Open for ${age} sessions · ${event.codes.join(', ')}`));
    row.open = event.stage === 'OPEN_REJECT' && event.day === 1;
    return row;
  }));
  if (!entries.length) get('events').append(element('p', 'No decisions match this filter.'));
}

async function loadAccount() {
  const id = get('account').value;
  const runId = run.id;
  const result = await request(`/api/runs/${runId}/accounts/${id}`);
  if (run.id !== runId || id !== get('account').value) return;
  detail = result;
  const { history, state } = detail;
  pairs(get('holdings'), [
    ['Final equity', money(history.at(-1))], ['Cash', money(state.cash)],
    ...funds.map((symbol, i) => [symbol, `${state.held[i]} shares`])
  ]);
  const canvas = get('chart');
  const ctx = canvas.getContext('2d');
  const min = Math.min(...history);
  const range = Math.max(...history) - min || 1;
  canvas.setAttribute('aria-label', `Account equity over ${history.length} sessions, from ${money(history[0])} to ${money(history.at(-1))}`);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#91d6ad';
  ctx.lineWidth = 4;
  ctx.beginPath();
  history.forEach((value, i) => ctx.lineTo(12 + i * 776 / (history.length - 1), 280 - (value - min) * 260 / range));
  ctx.stroke();
  decisions();
}

function errorMessage(error) {
  get('status').textContent = error.message;
}

async function runSimulation(event) {
  event?.preventDefault();
  const button = get('run').querySelector('button');
  button.disabled = true;
  get('status').textContent = 'Running simulation…';
  try {
    run = await request('/api/runs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario: get('scenario').value, seed: Number(get('seed').value) })
    });
    const s = run.summary;
    pairs(get('metrics'), [['Executed violations', s.executedViolations], ['Committed batches', s.committed],
      ['Rejected batches', s.rejected], ['Passive exception marks', s.passiveMarks]]);
    get('account').replaceChildren(...Array.from({ length: s.count }, (_, i) => new Option(`Client ${i + 1}`, i + 1)));
    get('filter').value = s.scenario === 'adversarial' ? 'reject' : 'all';
    await loadAccount();
    get('results').hidden = false;
    get('status').textContent = `${s.sessions} sessions completed · seed ${s.seed}`;
  } catch (error) {
    errorMessage(error);
  } finally {
    button.disabled = false;
  }
}

get('account').addEventListener('change', () => loadAccount().catch(errorMessage));
get('filter').addEventListener('change', decisions);
get('run').addEventListener('submit', runSimulation);
runSimulation();
