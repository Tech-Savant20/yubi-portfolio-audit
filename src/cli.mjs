import { parseArgs } from 'node:util';
import { simulate } from './engine.mjs';

try {
  const { values } = parseArgs({ options: {
    scenario: { type: 'string', default: 'baseline' },
    seed: { type: 'string', default: '42' },
    format: { type: 'string', default: 'text' }
  } });
  if (!/^\d+$/.test(values.seed) || !['text', 'json'].includes(values.format)) {
    throw new Error('Use a numeric seed and text or json format');
  }
  const { summary } = simulate({ ...values, seed: Number(values.seed) });
  console.log(values.format === 'json' ? JSON.stringify(summary) :
    Object.entries(summary).map(([key, value]) => `${key}: ${value}`).join('\n'));
  process.exitCode = Number(summary.executedViolations > 0);
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
