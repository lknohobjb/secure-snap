export const config = {
  api: { bodyParser: false },
};

export default async function handler(req, res) {
  const base = process.env.RENDER_BASE_URL;
  if (!base) {
    res.status(500).json({ ok: false, error: "RENDER_BASE_URL not set" });
    return;
  }

  const p = req.query.p;
  if (!p || typeof p !== "string" || !/^[a-zA-Z0-9_\-\/]+$/.test(p)) {
    res.status(400).json({ ok: false, error: "Bad path" });
    return;
  }

  // Собираем тело
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);

  const headers = {};
  if (req.headers["content-type"]) headers["content-type"] = req.headers["content-type"];
  if (req.headers["cookie"]) headers["cookie"] = req.headers["cookie"];
  if (req.headers["x-bootstrap-secret"]) headers["x-bootstrap-secret"] = req.headers["x-bootstrap-secret"];

  // транспортный токен — только для /api/upload
  if (p === "api/upload" && process.env.RENDER_API_TOKEN) {
    headers["x-api-token"] = process.env.RENDER_API_TOKEN;
  }

  // если p содержит query-строку (например, code=...)
  const targetUrl = `${base.replace(/\/+$/, "")}/${p.replace(/^\/+/, "")}`;

  try {
    const up = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
    });

    const text = await up.text();
    res.status(up.status);

    // пробрасываем set-cookie
    const setCookie = up.headers.get("set-cookie");
    if (setCookie) res.setHeader("set-cookie", setCookie);
    const ct = up.headers.get("content-type");
    if (ct) res.setHeader("content-type", ct);

    res.send(text);
  } catch (e) {
    res.status(502).json({ ok: false, error: "Upstream error" });
  }
}
