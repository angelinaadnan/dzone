// CF Pages Function — proxy ke connector /api/gas/run-tasks (ISI Cair + Pelunasan)
// POST /api/run-tasks  — hanya dipanggil dari PutriToolsPage di web internal

const CORS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function onRequestPost(context) {
  const { env } = context;
  const connUrl = env.CONNECTOR_URL || '';
  const connKey = env.CONNECTOR_API_KEY || '';

  if (!connUrl) {
    return new Response(JSON.stringify({ ok: false, error: 'CONNECTOR_URL not configured' }), { headers: CORS });
  }

  const resp = await fetch(`${connUrl}/api/gas/run-tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': connKey },
    signal: AbortSignal.timeout(290000),
  }).catch(e => null);

  if (!resp) {
    return new Response(JSON.stringify({ ok: false, error: 'Connector tidak bisa dihubungi' }), { headers: CORS });
  }

  const text = await resp.text().catch(() => '');
  try {
    const data = JSON.parse(text);
    return new Response(JSON.stringify(data), { headers: CORS });
  } catch {
    return new Response(JSON.stringify({
      ok: false,
      error: 'Response bukan JSON',
      status: resp.status,
      preview: text.slice(0, 300),
    }), { headers: CORS });
  }
}
