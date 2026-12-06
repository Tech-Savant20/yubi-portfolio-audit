import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { simulate } from './engine.mjs';

const host = '127.0.0.1';
const port = Number(process.env.PORT ?? 8787);
const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.mjs', ['app.mjs', 'text/javascript']]
]);
const runs = new Map();

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  const send = (status, data, type = 'application/json') => {
    res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` });
    res.end(type === 'application/json' ? JSON.stringify(data) : data);
  };
  if (req.headers.host !== `${host}:${port}`) return send(403, { error: 'Use the loopback URL' });
  try {
    if (req.method === 'GET' && files.has(req.url)) {
      const [file, type] = files.get(req.url);
      return send(200, await readFile(new URL(`../public/${file}`, import.meta.url)), type);
    }
    if (req.method === 'POST' && req.url === '/api/runs') {
      if (req.headers['content-type'] !== 'application/json' ||
          (req.headers.origin && req.headers.origin !== `http://${host}:${port}`)) {
        return send(415, { error: 'Expected same-origin JSON' });
      }
      let body = '';
      for await (const chunk of req.setEncoding('utf8')) {
        body += chunk;
        if (body.length > 1024) {
          send(413, { error: 'Request too large' });
          return;
        }
      }
      const options = JSON.parse(body);
      if (!options || typeof options.scenario !== 'string' || !Number.isInteger(options.seed)) {
        return send(400, { error: 'Provide a scenario and integer seed' });
      }
      const run = simulate({ scenario: options.scenario, seed: options.seed });
      const id = randomUUID();
      runs.set(id, run);
      if (runs.size > 5) runs.delete(runs.keys().next().value);
      return send(201, { id, summary: run.summary });
    }
    const match = /^\/api\/runs\/([a-f0-9-]{36})\/accounts\/(\d{1,2})$/.exec(req.url);
    if (req.method === 'GET' && match) {
      const detail = runs.get(match[1])?.accounts[Number(match[2]) - 1];
      if (detail) return send(200, detail);
    }
    return send(404, { error: 'Resource unavailable' });
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError) {
      return send(400, { error: 'Invalid scenario or seed' });
    }
    console.error(error);
    return send(500, { error: 'Request failed' });
  }
});

server.listen(port, host, () => console.log(`http://${host}:${port}`));
