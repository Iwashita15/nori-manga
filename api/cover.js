const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const valid = new RegExp(
  "^" + uuid + "/" + uuid + "[.](?:jpg|jpeg|png|webp|gif)[.]512[.]jpg$",
  "i",
);
module.exports = async (req, res) => {
  const key = new URL(req.url, "https://localhost").searchParams.get("key");
  if (req.method !== "GET" || !valid.test(key)) return res.status(400).end();
  try {
    const r = await fetch("https://uploads.mangadex.org/covers/" + key, {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: { "User-Agent": "NoriManga/1.0" },
    });
    if (!r.ok) return res.status(r.status).end();
    const type = r.headers.get("content-type")?.split(";")[0];
    if (!["image/jpeg", "image/png", "image/webp"].includes(type))
      return res.status(502).end();
    const bytes = Buffer.from(await r.arrayBuffer());
    res.setHeader("Content-Type", type);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=86400");
    res.end(bytes);
  } catch {
    res.status(502).end();
  }
};
