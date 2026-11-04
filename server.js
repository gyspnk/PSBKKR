'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { getLivePricing } = require('./lib/sheet');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const FALLBACK_FILE = path.join(ROOT, 'data', 'fallback.json');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const CACHE_TTL_MS = 10_000;
const FORCE_COOLDOWN_MS = 5_000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

let cache = null;
let cacheAt = 0;
let inflight = null;
let lastError = null;
let lastForceAt = 0;

async function readFallback() {
  try {
    const raw = await fs.readFile(FALLBACK_FILE, 'utf8');
    const data = JSON.parse(raw);
    data.meta = {
      ...data.meta,
      stale: true,
      warning: lastError || 'Data live belum tersedia; menampilkan cadangan.',
    };
    return data;
  } catch (error) {
    return null;
  }
}

async function refresh(force = false) {
  if (!force && cache && Date.now() - cacheAt < CACHE_TTL_MS) return cache;
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const live = await getLivePricing();
      cache = live;
      cacheAt = Date.now();
      lastError = null;
      return cache;
    } catch (error) {
      lastError = error.message;
      if (cache) {
        return {
          ...cache,
          meta: {
            ...cache.meta,
            stale: true,
            warning: lastError,
            lastAttemptAt: new Date().toISOString(),
          },
        };
      }
      const fallback = await readFallback();
      if (fallback) {
        cache = fallback;
        cacheAt = Date.now();
        return cache;
      }
      throw error;
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

function sendJson(response, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    ...extraHeaders,
  });
  response.end(body);
}

async function serveStatic(request, response, pathname) {
  let normalized = pathname;
  if (normalized.endsWith('/')) normalized += 'index.html';
  if (normalized === '') normalized = '/index.html';

  const filePath = path.resolve(PUBLIC_DIR, `.${normalized}`);
  const publicRoot = path.resolve(PUBLIC_DIR) + path.sep;
  if (!filePath.startsWith(publicRoot)) {
    response.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) throw new Error('Not a file');
    const extension = path.extname(filePath).toLowerCase();
    const isCode = extension === '.html' || extension === '.css' || extension === '.js';
    const body = await fs.readFile(filePath);
    response.writeHead(200, {
      'content-type': MIME[extension] || 'application/octet-stream',
      'content-length': body.length,
      'cache-control': isCode ? 'no-cache' : 'public, max-age=86400',
      'last-modified': stat.mtime.toUTCString(),
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
    response.end(
      '<!doctype html><meta charset="utf-8"><title>Tidak ditemukan</title><body style="font-family:system-ui;padding:48px"><h1>404</h1><p>Halaman tidak ditemukan.</p><a href="/">Kembali ke beranda</a></body>',
    );
  }
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  response.setHeader('x-content-type-options', 'nosniff');
  response.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  response.setHeader('x-frame-options', 'SAMEORIGIN');

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' });
    response.end('Method not allowed');
    return;
  }

  if (pathname === '/api/pricing') {
    try {
      const wantsForce = url.searchParams.get('refresh') === '1';
      const force = wantsForce && Date.now() - lastForceAt > FORCE_COOLDOWN_MS;
      if (force) lastForceAt = Date.now();
      const data = await refresh(force);
      const etag = `"psb-${data.meta.revision}${data.meta.stale ? '-stale' : ''}"`;
      if (request.headers['if-none-match'] === etag) {
        response.writeHead(304, { etag, 'cache-control': 'no-store' });
        response.end();
        return;
      }
      sendJson(response, 200, data, { etag });
    } catch (error) {
      sendJson(response, 503, {
        error: 'Data biaya belum bisa dimuat.',
        detail: error.message,
        sourceUrl: `https://docs.google.com/spreadsheets/d/1s7ZDikVp7EdQbaVtmUH-UaM1LWG5mgTc9gkTiLBLpg0/edit?usp=sharing`,
      });
    }
    return;
  }

  if (pathname === '/api/health') {
    sendJson(response, 200, {
      ok: Boolean(cache),
      stale: cache ? Boolean(cache.meta.stale) : true,
      revision: cache ? cache.meta.revision : null,
      fetchedAt: cache ? cache.meta.fetchedAt : null,
      lastError,
      now: new Date().toISOString(),
    });
    return;
  }

  await serveStatic(request, response, pathname);
});

server.on('clientError', (error, socket) => {
  if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});

(async () => {
  const fallback = await readFallback();
  if (fallback) {
    cache = fallback;
    cacheAt = 0;
  }

  server.listen(PORT, HOST, () => {
    console.log(`PSB Kanaan siap di http://${HOST}:${PORT}`);
    console.log(`Sumber data: Google Sheets ${process.env.SHEET_ID || '1s7ZDikVp7EdQbaVtmUH-UaM1LWG5mgTc9gkTiLBLpg0'}`);
  });

  refresh(true)
    .then((data) => {
      console.log(`Data live dimuat: ${data.meta.levelCount} jenjang, revisi ${data.meta.revision}`);
    })
    .catch((error) => {
      console.error(`Gagal memuat data live: ${error.message}`);
    });
})();
