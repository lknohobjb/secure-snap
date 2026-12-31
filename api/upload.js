// Vercel Serverless Function: проксирует multipart/form-data на Render,
// добавляя секретный X-API-Token. Токен живёт только в серверных env Vercel.

export const config = {
  api: {
    bodyParser: false, // важно: принимаем поток multipart/form-data как есть
  },
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  const target = process.env.RENDER_UPLOAD_URL; // https://secure-snap-server.onrender.com/api/upload
  const token = process.env.RENDER_API_TOKEN;   // тот же, что API_TOKEN на Render

  if (!target || !token) {
    res.status(500).json({ ok: false, error: 'Server is not configured' });
    return;
  }

  try {
    const headers = {
      'X-API-Token': token,
      'content-type': req.headers['content-type'] || '',
    };
    if (req.headers['content-length']) {
      headers['content-length'] = req.headers['content-length'];
    }

    const upstream = await fetch(target, {
      method: 'POST',
      headers,
      body: req,
      duplex: 'half',
    });

    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader('content-type', upstream.headers.get('content-type') || 'application/json');
    res.send(text);
  } catch (e) {
    res.status(502).json({ ok: false, error: 'Upstream error' });
  }
}
