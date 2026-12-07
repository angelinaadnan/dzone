// CF Pages Function — login aplikasi Scan Opname SN (/opname.html)
// POST /api/opname-auth   Body: { user, password, ts }
//
// - Password dicek terhadap USER_ACCOUNTS di index.html milik situs ini sendiri (sumber yang sama dengan
//   layar login dz-one), jadi tidak ada daftar password kedua yang harus dirawat.
// - Hanya user yang ada di OPNAME_ACCESS (functions/_lib/opname-access.js) yang boleh masuk.
// - JWT HS256 12 jam. Kunci: env OPNAME_JWT_SECRET, atau diturunkan dari DOC_ARCHIVE_JWT_SECRET
//   (HMAC 'opname-scan') — token opname TIDAK berlaku di Arsip Dokumen dan sebaliknya.

import { OPNAME_ACCESS, opnameSecret, jwtSign } from '../_lib/opname-access.js';

const H = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const err = (msg, status) => new Response(JSON.stringify({ error: msg }), { status, headers: H });

// Ambil daftar akun dari index.html situs ini
async function loadAccounts(context) {
  const origin = new URL(context.request.url).origin;
  const res = context.env.ASSETS
    ? await context.env.ASSETS.fetch(new Request(origin + '/index.html'))
    : await fetch(origin + '/index.html');
  const html = await res.text();
  const start = html.indexOf('var USER_ACCOUNTS = [');
  if (start < 0) throw new Error('USER_ACCOUNTS tidak ditemukan');
  const end = html.indexOf('}];', start);
  const block = html.slice(start, end + 2);
  const out = {};
  for (const m of block.matchAll(/\{([^{}]*)\}/g)) {
    const o = m[1];
    const name = (o.match(/name:\s*'([^']*)'/) || [])[1];
    const pass = (o.match(/password:\s*'([^']*)'/) || [])[1];
    if (name && pass != null && !/disabled:\s*true/.test(o)) out[name] = pass;
  }
  return out;
}

function eq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

export async function onRequestPost(context) {
  let body;
  try { body = await context.request.json(); } catch (_) { return err('Body harus JSON.', 400); }
  const { user, password, ts } = body || {};
  if (!user || typeof user !== 'string' || !password || typeof password !== 'string') return err('Nama dan password wajib diisi.', 400);
  if (typeof ts !== 'number' || Math.abs(Date.now() - ts) > 5 * 60 * 1000) return err('Jam HP/laptop tidak sesuai. Cek tanggal & jam, lalu coba lagi.', 401);

  const secret = await opnameSecret(context.env);
  if (!secret) return err('Kunci token belum dikonfigurasi di server.', 503);

  // nama tidak peka huruf besar/kecil, tapi disimpan sesuai ejaan di daftar akun
  let accounts;
  try { accounts = await loadAccounts(context); } catch (e) { return err('Daftar akun tidak terbaca: ' + e.message, 503); }
  const name = Object.keys(accounts).find(n => n.toLowerCase() === user.trim().toLowerCase());
  if (!name || !eq(accounts[name], password)) return err('Nama atau password salah.', 403);

  const access = OPNAME_ACCESS[name];
  if (!access) return err('Akun ini belum diberi akses Scan Opname. Hubungi Angel.', 403);

  const now = Math.floor(Date.now() / 1000);
  const token = await jwtSign({ sub: name, aud: 'opname', iat: now, exp: now + 12 * 3600 }, secret);
  return new Response(JSON.stringify({ token, user: name, access }), { headers: H });
}
