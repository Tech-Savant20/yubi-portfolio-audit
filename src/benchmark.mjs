import { cpus, platform } from 'node:os';
import { performance } from 'node:perf_hooks';
import { simulate } from './engine.mjs';

console.log(JSON.stringify({ runtime: process.version, platform: platform(), cpu: cpus()[0].model }));
for (const count of [50, 500]) {
  const options = { count, scenario: 'adversarial', seed: 42 };
  for (let i = 0; i < 5; i++) simulate(options);
  const times = [];
  let peakHeapMiB = 0;
  for (let i = 0; i < 25; i++) {
    const start = performance.now();
    const { summary } = simulate(options);
    times.push(performance.now() - start);
    peakHeapMiB = Math.max(peakHeapMiB, process.memoryUsage().heapUsed / 2 ** 20);
    if (summary.executedViolations) throw new Error('Benchmark violated a ledger invariant');
  }
  times.sort((a, b) => a - b);
  console.log(JSON.stringify({ count, samples: times.length, p50Ms: times[12], p95Ms: times[23],
    accountSessionsPerSecond: count * 504 * 1000 / times[12], peakSampledHeapMiB: peakHeapMiB }));
}
