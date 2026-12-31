export default async function handler(req, res) {
  const base = process.env.RENDER_ONETIME_URL;
  if (!base) { res.status(500).json({ ok: false }); return; }
  try {
    if (req.method === 'POST' && req.query.fetch) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      const up = await fetch(`${base}/${encodeURIComponent(req.query.fetch)}/fetch`, {
        method: 'POST',
        headers: { 'content-type': req.headers['content-type'] || '' },
        body,
      });
      res.status(up.status).send(await up.text());
      return;
    }
    if (req.method === 'POST' && req.query.ack) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      const up = await fetch(`${base}/${encodeURIComponent(req.query.ack)}/ack`, {
        method: 'POST',
        headers: { 'content-type': req.headers['content-type'] || '' },
        body,
      });
      res.status(up.status).send(await up.text());
      return;
    }
    if (req.method === 'POST') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      const up = await fetch(base, {
        method: 'POST',
        headers: { 'content-type': req.headers['content-type'] || '' },
        body,
      });
      res.status(up.status).send(await up.text());
      return;
    }
    res.status(405).json({ ok: false });
  } catch (e) {
    res.status(502).json({ ok: false });
  }
}
