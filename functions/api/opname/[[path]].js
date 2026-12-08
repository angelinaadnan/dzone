// CF Pages Function — proxy aplikasi Scan Opname SN ke connector /api/stock-opname/sesi/*
// Token: JWT dari /api/opname-auth. Hak akses per cabang & mode: functions/_lib/opname-access.js
// CF env: CONNECTOR_URL, CONNECTOR_API_KEY (+ OPNAME_JWT_SECRET atau DOC_ARCHIVE_JWT_SECRET)

import { OPNAME_ACCESS, boleh, opnameSecret, jwtVerify } from '../../_lib/opname-access.js';

const H = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const err = (msg, status) => new Response(JSON.stringify({ error: msg }), { status, headers: H });

export async function onRequest(context) {
  const { request, env, params } = context;
  const url = new URL(request.url);
  const method = request.method;
  if (!['GET', 'POST', 'DELETE'].includes(method)) return err('Metode tidak didukung.', 405);

  // ── token
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return err('Silakan login dulu.', 401);
  const secret = await opnameSecret(env);
  if (!secret) return err('Kunci token belum dikonfigurasi di server.', 503);
  let user;
  try { user = (await jwtVerify(token, secret)).sub; } catch (_) { return err('Sesi login habis. Silakan login lagi.', 401); }
  const access = OPNAME_ACCESS[user];
  if (!access) return err('Akun ini tidak punya akses Scan Opname.', 403);

  const connUrl = env.CONNECTOR_URL || '', connKey = env.CONNECTOR_API_KEY || '';
  if (!connUrl || !connKey) return err('Connector belum dikonfigurasi.', 503);
  const up = (path, init = {}) => fetch(`${connUrl}/api/stock-opname/sesi${path}`, {
    ...init,
    headers: { 'X-Api-Key': connKey, 'X-Opname-User': user, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const pass = async r => new Response(await r.text(), { status: r.status, headers: H });

  const parts = params.path ? (Array.isArray(params.path) ? params.path : [params.path]) : [];
  if (parts[0] !== 'sesi') return err('Tidak ditemukan.', 404);
  const rest = parts.slice(1);
  let mode = (url.searchParams.get('mode') || 'OPS').toUpperCase();

  // GET /sesi?mode= → hanya cabang yang boleh dilihat user ini (akun khusus audit otomatis ke mode AUDIT)
  if (rest.length === 0 && method === 'GET') {
    if (!access[mode]) mode = ['OPS', 'AUDIT'].find(m => access[m]);
    if (!mode) return err('Akun ini tidak punya akses Scan Opname.', 403);
    const r = await up(`?mode=${encodeURIComponent(mode)}`);
    if (!r.ok) return pass(r);
    const d = await r.json();
    d.cabang = d.cabang.filter(c => boleh(access, mode, c.cabang));
    d.user = user; d.lihat = !!access.lihat; d.modes = ['OPS', 'AUDIT'].filter(m => access[m]);
    return new Response(JSON.stringify(d), { headers: H });
  }

  // POST /sesi → Mulai opname
  if (rest.length === 0 && method === 'POST') {
    let b; try { b = await request.json(); } catch (_) { return err('Body harus JSON.', 400); }
    const m = String(b.mode || 'OPS').toUpperCase(), cab = String(b.cabang || '').toUpperCase();
    if (access.lihat || !boleh(access, m, cab)) return err(`Akun ini tidak boleh memulai opname ${cab}.`, 403);
    return pass(await up('', { method: 'POST', body: JSON.stringify({ mode: m, cabang: cab }) }));
  }

  // /sesi/:id/... → cek sesi milik cabang yang boleh
  const id = rest[0];
  if (!/^\d+$/.test(id)) return err('Tidak ditemukan.', 404);
  const action = rest.slice(1);
  const allowed =
    (method === 'GET' && (action.length === 0 || (action.length === 1 && action[0] === 'kurang'))) ||
    (method === 'POST' && action.length === 1 && ['scan', 'tarik-ulang', 'tutup'].includes(action[0])) ||
    (method === 'DELETE' && action.length === 2 && action[0] === 'scan');
  if (!allowed) return err('Tidak ditemukan.', 404);

  const sr = await up(`/${id}?recent=0`);
  if (!sr.ok) return pass(sr);
  const sesi = (await sr.json()).sesi;
  if (!boleh(access, sesi.mode, sesi.cabang)) return err(`Akun ini tidak punya akses opname ${sesi.cabang}.`, 403);
  if (method !== 'GET' && access.lihat) return err('Akun ini hanya bisa melihat.', 403);

  const path = `/${id}${action.length ? '/' + action.map(encodeURIComponent).join('/') : ''}${url.search}`;
  if (method === 'GET') return pass(await up(path));
  const body = method === 'POST' ? await request.text() : undefined;
  return pass(await up(path, { method, body }));
}
