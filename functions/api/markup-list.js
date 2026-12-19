// Cloudflare Pages Function — daftar MARK UP
// GET /api/markup-list → CSV tab "Markup_Web" (Sheet GPTC), diambil dari sisi server
// supaya link CSV tidak tampil di halaman web.
// Link CSV disimpan di Cloudflare Pages → Settings → Variables and Secrets: MARKUP_CSV_URL

// SEMENTARA (hapus setelah MARKUP_CSV_URL diisi di Cloudflare dan link lama dimatikan)
const FALLBACK_CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRNT2vbLH0yQ9VejluiggNZV5zo8Juo_x_ZYg-FTaDx67mJWWby1ZkpbRNpuuH-0MdnAxTEybr_HEdO/pub?gid=1283794554&single=true&output=csv';

export async function onRequestGet(context) {
  const base = context.env.MARKUP_CSV_URL || FALLBACK_CSV_URL;
  try {
    const res = await fetch(base + (base.indexOf('?') === -1 ? '?' : '&') + 't=' + Math.floor(Date.now() / 60000));
    if (!res.ok) {
      return new Response('Gagal mengambil data markup (' + res.status + ')', { status: 502, headers: { 'Cache-Control': 'no-store' } });
    }
    return new Response(await res.text(), {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    return new Response('Gagal mengambil data markup: ' + e.message, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
