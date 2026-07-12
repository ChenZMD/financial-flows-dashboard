#!/usr/bin/env node
/**
 * jin10-flash-proxy.js
 * 金十开放平台「市场快讯」REST 中转代理
 * 解决：① 需 secret-key 鉴权（key 不能放前端）  ② 可能的 CORS 限制
 *
 * 用法：
 *   set JIN10_SECRET_KEY=你的金十开放平台key
 *   node jin10-flash-proxy.js
 *
 * 前端调用（看板里改成这样）：
 *   http://localhost:8788/jin10/flash?category=1
 *   http://localhost:8788/jin10/flash?category=1&contain=黄金
 *   http://localhost:8788/jin10/flash/classify
 */
const http = require('http');
const https = require('https');
const { URL } = require('url');

const PORT = process.env.PORT || 8788;
const KEY = process.env.JIN10_SECRET_KEY || '';
const UP = 'https://open-data-api.jin10.com';

const server = http.createServer((req, res) => {
  // 允许前端（含 file:// / 任意源）跨域调用本中转
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  let upstream;
  try {
    const u = new URL(req.url, `http://localhost:${PORT}`);
    if (u.pathname === '/jin10/flash') {
      upstream = `${UP}/data-api/flash${u.search}`;
    } else if (u.pathname === '/jin10/flash/classify') {
      upstream = `${UP}/data-api/flash/classify`;
    } else if (u.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('ok');
    } else {
      res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ error: 'not found' }));
    }
  } catch (e) {
    res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ error: 'bad request', detail: e.message }));
  }

  if (!KEY) {
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ error: 'missing JIN10_SECRET_KEY env (set it to your jin10 open-platform key)' }));
  }

  const r = https.request(upstream, {
    method: 'GET',
    headers: {
      'secret-key': KEY,
      'User-Agent': 'Mozilla/5.0',
      'Referer': 'https://open.jin10.com/'
    }
  }, (upRes) => {
    res.writeHead(upRes.statusCode, { 'content-type': 'application/json; charset=utf-8' });
    upRes.pipe(res);
  });
  r.on('error', (e) => {
    res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'upstream error', detail: e.message }));
  });
  r.end();
});

server.listen(PORT, () => {
  console.log(`[jin10-flash-proxy] listening on http://localhost:${PORT} (key ${KEY ? 'SET' : 'MISSING - set JIN10_SECRET_KEY'})`);
});
