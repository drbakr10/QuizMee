export async function handleThemeRoutes(request, env) {
  const url = new URL(request.url);
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Secret',
    'Content-Type': 'application/json'
  };
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

  const app = (url.searchParams.get('app') || 'quizme').toLowerCase();
  if (request.method === 'GET') {
    const raw = await env.THEME_KV.get('theme:' + app);
    return new Response(raw || JSON.stringify({ app, theme: 'default', published: false }), { headers: cors });
  }
  if (request.method === 'POST') {
    const bearer = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const secret = request.headers.get('X-Admin-Secret') || bearer;
    if (!env.ADMIN_SECRET || secret !== env.ADMIN_SECRET) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });
    }
    const body = await request.json();
    const record = { app: (body.app || app).toLowerCase(), theme: body.theme || 'default', published: Boolean(body.published) };
    await env.THEME_KV.put('theme:' + record.app, JSON.stringify(record));
    return new Response(JSON.stringify({ ok: true, data: record }), { headers: cors });
  }
  return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: cors });
}
