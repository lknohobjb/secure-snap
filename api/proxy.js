export default async function handler(req, res) {
  const base = process.env.RENDER_BASE_URL;
  const token = process.env.RENDER_API_TOKEN;
  if (!base) { res.status(500).json({ ok: false }); return; }

  const path = req.query.p || '';
  if (!path || !/^[a-zA-Z0-9_\-\/]+$/.test(path)) {
    res.status(400).json({ ok: false });
    return;
  }

  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);

  const headers = { 'content-type': req.headers['content-type'] || '' };
  if (req.headers['cookie']) headers['cookie'] = req.headers['cookie'];
  if (path === 'api/upload' && token) headers['X-API-Token'] = token;
  if (req.headers['x-bootstrap-secret']) headers['X-Bootstrap-Secret'] = req.headers['x-bootstrap-secret'];

  try {
    const up = await fetch(`${base}/${path}`, {
      method: req.method,
      headers,
      body: req.method === 'GET' ? undefined : body,
    });
    const text = await up.text();
    res.status(up.status);
    for (const [k, v] of up.headers.entries()) {
      if (k.toLowerCase() === 'set-cookie') res.setHeader('set-cookie', v);
      else if (k.toLowerCase() === 'content-type') res.setHeader('content-type', v);
    }
    res.send(text);
  } catch (e) {
    res.status(502).json({ ok: false, error: 'Upstream error' });
  }
}
