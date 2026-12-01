// One throwaway HTTP server per run: serves the task page and records what the page submits.
import http from 'node:http';

const BROWSER_UA = /Mozilla|Chrome/;

export function serve(task, { host = '127.0.0.1' } = {}) {
  const subs = [];
  const requests = [];
  const live = new Set();
  const gone = new Set();
  let done = false;

  const json = (res, code, obj) => {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(obj));
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const p = url.searchParams.get('p');
    if (url.pathname === '/__bench/state') { if (p && !gone.has(p)) live.add(p); json(res, 200, { done }); return; }
    if (url.pathname === '/__bench/bye') { if (p) { live.delete(p); gone.add(p); } res.writeHead(204); res.end(); return; }
    requests.push({ method: req.method, path: url.pathname, ua: req.headers['user-agent'] ?? '' });
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(task.html());
      return;
    }
    if (req.method === 'POST' && url.pathname === '/submit') {
      let raw = '';
      req.on('data', (c) => { raw += c; if (raw.length > 1e6) req.destroy(); });
      req.on('end', () => {
        let body = null;
        try { body = JSON.parse(raw); } catch { json(res, 400, { ok: false, error: 'Bad request.' }); return; }
        const response = task.submit ? task.submit(body) : { ok: false, error: 'Nothing to submit here.' };
        subs.push({ at: Date.now(), body, response });
        json(res, 200, response);
      });
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  });

  const ready = new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, host, () => resolve());
  });

  return {
    ready,
    get url() { return `http://localhost:${server.address().port}/`; },
    subs,
    requests,
    nonBrowserRequests: () => requests.filter((r) => !BROWSER_UA.test(r.ua)).length,
    finish() { done = true; },
    // Every page that loaded has said goodbye: closed, or navigated away.
    tabClosed: () => done && live.size === 0,
    pagesSeen: () => live.size + gone.size,
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); }),
  };
}
