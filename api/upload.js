export default async function handler(req, res) {
  const base = process.env.RENDER_BASE_URL;
  const token = process.env.RENDER_API_TOKEN;
  if (!base || !token) { res.status(500).json({ ok: false }); return; }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const headers = {
    'X-API-Token': token,
    'content-type': req.headers['content-type'] || '',
  };
  if (req.headers['cookie']) headers['cookie'] = req.headers['cookie'];
  try {
    const up = await fetch(`${base}/api/upload`, { method: 'POST', headers, body });
    const text = await up.text();
    res.status(up.status);
    res.setHeader('content-type', up.headers.get('content-type') || 'application/json');
    res.send(text);
  } catch (e) {
    res.status(502).json({ ok: false, error: 'Upstream error' });
  }
}
