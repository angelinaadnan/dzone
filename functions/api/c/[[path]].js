// Cloudflare Pages Function — proxy umum ke connector
// /api/c/<path>  →  <CONNECTOR_URL>/<path>   (method, query, body diteruskan apa adanya)
// Kunci connector (env.CONNECTOR_API_KEY) disisipkan di sini, di server,
// sehingga TIDAK perlu lagi ada di halaman web (index.html).
// CF env: CONNECTOR_URL (opsional), CONNECTOR_API_KEY (wajib)

const DEFAULT_CONNECTOR = 'https://connectoracc.dzoutlet.co.id';

// Header yang tidak boleh diteruskan ke connector
const DROP_REQ = new Set([
  'host', 'cookie', 'origin', 'referer', 'content-length', 'connection', 'x-api-key', 'x-real-ip',
  'accept-encoding', 'transfer-encoding', 'upgrade', 'te', 'keep-alive',
]);
// Header respons yang tidak diteruskan ke browser
const DROP_RES = new Set([
  'set-cookie', 'content-length', 'content-encoding', 'transfer-encoding', 'connection',
  'access-control-allow-origin', 'access-control-allow-credentials', 'access-control-allow-headers',
  'access-control-allow-methods', 'access-control-expose-headers', 'keep-alive',
]);

const J = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const err = (msg, status) => new Response(JSON.stringify({ ok: false, error: msg }), { status, headers: J });

export async function onRequest(context) {
  const { request, env, params } = context;
  const url = new URL(request.url);

  // Hanya halaman kita sendiri (same-origin) yang boleh memakai proxy dari browser.
  const origin = request.headers.get('Origin');
  if (origin) {
    let oh = '';
    try { oh = new URL(origin).host; } catch (_) {}
    if (oh !== url.host) return err('Origin tidak diizinkan.', 403);
  }

  const key = env.CONNECTOR_API_KEY || '';
  if (!key) return err('CONNECTOR_API_KEY belum dikonfigurasi di server.', 503);
  const base = (env.CONNECTOR_URL || DEFAULT_CONNECTOR).replace(/\/+$/, '');

  const parts = params.path ? (Array.isArray(params.path) ? params.path : [params.path]) : [];
  if (parts.length === 0 || parts.some(p => p === '..' || p === '.' || p === '')) return err('Path tidak valid.', 400);
  const target = base + '/' + parts.map(encodeURIComponent).join('/') + url.search;

  const headers = new Headers();
  for (const [k, v] of request.headers) {
    const lk = k.toLowerCase();
    if (DROP_REQ.has(lk) || lk.startsWith('cf-') || lk.startsWith('sec-') || lk.startsWith('x-forwarded-')) continue;
    headers.set(k, v);
  }
  headers.set('X-API-Key', key);
  headers.set('X-Dz-Caller', 'cf-proxy'); // penanda untuk log pemakaian kunci di connector

  const init = { method: request.method, headers, redirect: 'manual' };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
    init.duplex = 'half';
  }

  let up;
  try {
    up = await fetch(target, init);
  } catch (e) {
    return err('Connector tidak bisa dihubungi: ' + e.message, 502);
  }

  const out = new Headers();
  for (const [k, v] of up.headers) if (!DROP_RES.has(k.toLowerCase())) out.set(k, v);
  out.set('Cache-Control', 'no-store');
  return new Response(up.body, { status: up.status, statusText: up.statusText, headers: out });
}
