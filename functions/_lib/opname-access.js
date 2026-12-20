// Hak akses aplikasi Scan Opname SN (/opname.html) — dipakai oleh /api/opname-auth dan /api/opname/*
//
// Format: 'Nama akun dz-one': { OPS: [cabang...], AUDIT: [cabang...], lihat: true }
//   OPS   = opname rutin admin cabang  → hasil ke Sheet "Opname SN – MG · TC · POINS"
//   AUDIT = opname auditor              → hasil ke Sheet "MASTER Audit Opname SN"
//   '*'   = semua gudang (lihat CABANG)
//   lihat = hanya boleh melihat (tidak bisa scan / mulai / tutup)
// Nama harus sama persis dengan USER_ACCOUNTS di index.html.
// 'MG' = sesi gabungan lama (sebelum dipecah per gudang): masih bisa dibuka/ditutup, tidak bisa dimulai lagi.
const MANGGA_DUA = ['M2 ADL', 'M2 DZ', 'MG'];

export const OPNAME_ACCESS = {
  'Angel': { OPS: ['*'], AUDIT: ['*'] },
  'Santo': { OPS: ['*'], AUDIT: ['*'] },
  'Liana': { OPS: ['*'], AUDIT: ['*'], lihat: true },
  // TC & POINS sementara opname manual di laptop (Sheet). Kalau mau pakai web scan, aktifkan lagi:
  // 'TC LUVI': { OPS: ['TC DZ', 'TC HOI', 'TC NMC'] }, 'TC RIZAL': { OPS: ['TC DZ', 'TC HOI', 'TC NMC'] }, 'PS DARTIK': { OPS: ['POINS'] }, 'PS TITI': { OPS: ['POINS'] },
  'Admin Ratih': { OPS: MANGGA_DUA },
  'Ops': { OPS: MANGGA_DUA },
  'Admin OL Dinda': { OPS: MANGGA_DUA },
  'Aldi': { OPS: MANGGA_DUA },
  'Deden': { OPS: MANGGA_DUA },
  // Auditor (hasil ke Sheet MASTER Audit Opname SN)
  'GITA': { AUDIT: ['*'] },
};

export const CABANG = ['M2 ADL', 'M2 DZ', 'TC DZ', 'TC HOI', 'TC NMC', 'POINS'];

export function boleh(access, mode, cabang) {
  const list = access && access[mode];
  return !!list && (list.includes('*') || list.includes(cabang));
}

function b64url(s) { return btoa(s).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_'); }
function fromB64url(s) { return atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(s.length + (4 - s.length % 4) % 4, '=')); }

async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg)));
}

// Kunci JWT opname: OPNAME_JWT_SECRET, atau turunan DOC_ARCHIVE_JWT_SECRET (beda kunci → token tidak bisa dipakai silang)
export async function opnameSecret(env) {
  if (env.OPNAME_JWT_SECRET) return env.OPNAME_JWT_SECRET;
  if (!env.DOC_ARCHIVE_JWT_SECRET) return '';
  const raw = await hmac(env.DOC_ARCHIVE_JWT_SECRET, 'opname-scan');
  return Array.from(raw).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function jwtSign(payload, secret) {
  const msg = `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url(JSON.stringify(payload))}`;
  const sig = await hmac(secret, msg);
  return `${msg}.${b64url(String.fromCharCode(...sig))}`;
}

export async function jwtVerify(token, secret) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('malformed');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const sig = Uint8Array.from(fromB64url(parts[2]), c => c.charCodeAt(0));
  const ok = await crypto.subtle.verify('HMAC', key, sig, new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new Error('invalid signature');
  const p = JSON.parse(fromB64url(parts[1]));
  if (p.aud !== 'opname') throw new Error('wrong audience');
  if (typeof p.exp !== 'number' || p.exp < Math.floor(Date.now() / 1000)) throw new Error('expired');
  return p;
}
