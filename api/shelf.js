const file = "shelf.json";
const id = /^[0-9a-f-]{36}$/;
function merge(state, updates) {
  if (!Array.isArray(updates) || updates.length > 100) throw Error();
  for (const u of updates) {
    const fields = (object, names) =>
      Object.fromEntries(
        names.map((k) => {
          const v = object[k];
          if (
            v != null &&
            typeof v !== "string" &&
            typeof v !== "number" &&
            typeof v !== "boolean"
          )
            throw Error();
          if (typeof v === "string" && v.length > 2000) throw Error();
          return [k, v];
        }),
      );
    const b = fields(u.book, [
      "id",
      "title",
      "year",
      "status",
      "description",
      "cover",
    ]);
    if (
      !id.test(b.id) ||
      typeof b.title !== "string" ||
      !Number.isSafeInteger(u.at) ||
      u.at < 0 ||
      u.at > Date.now() + 300000
    )
      throw Error();
    if (b.cover?.startsWith("https://uploads.mangadex.org/covers/"))
      b.cover = "/api/cover?key=" + b.cover.split("/covers/")[1];
    if (b.cover && !b.cover.startsWith("/api/cover?key=")) throw Error();
    const row = (state.items[b.id] ??= { book: b });
    if (typeof u.favorite === "boolean") {
      if ((row.starTime ?? -1) < u.at)
        Object.assign(row, { favorite: u.favorite, starTime: u.at });
    } else {
      if (!id.test(u.chapter?.id) || !Number.isInteger(u.page) || u.page < 0)
        throw Error();
      if ((row.time ?? -1) < u.at)
        Object.assign(row, {
          chapter: fields(u.chapter, [
            "id",
            "title",
            "num",
            "group",
            "external",
            "vol",
          ]),
          page: u.page,
          time: u.at,
        });
    }
  }
}
async function handle(req, res, blob) {
  res.setHeader("Cache-Control", "private, no-store");
  const post = req.method === "POST";
  if (!post && req.method !== "GET") return res.status(405).end();
  if (post && !req.headers["content-type"]?.startsWith("application/json"))
    return res.status(415).end();
  const data = post ? req.body : {};
  if (
    post &&
    (!Array.isArray(data?.updates) ||
      !data.updates.length ||
      JSON.stringify(data).length > 250000)
  )
    return res.status(400).end();
  if (req.cookies?.["__Host-nori"])
    res.setHeader(
      "Set-Cookie",
      "__Host-nori=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
    );
  for (let attempt = 0; attempt < 4; attempt++) {
    const result = await blob.get(file, { access: "private", useCache: false });
    const state = result
      ? await new Response(result.stream).json()
      : { items: {} };
    if (post) {
      try {
        merge(state, data.updates);
      } catch {
        return res.status(400).end();
      }
      if (Buffer.byteLength(JSON.stringify(state)) > 3000000)
        return res.status(413).end();
      if (result && !result.blob.etag) throw Error("Missing version");
      try {
        await blob.put(file, JSON.stringify(state), {
          access: "private",
          addRandomSuffix: false,
          allowOverwrite: !!result,
          ifMatch: result?.blob.etag,
          contentType: "application/json",
        });
      } catch (e) {
        if (attempt === 3) throw e;
        continue;
      }
    }
    return res.json({ items: Object.values(state.items), now: Date.now() });
  }
}
module.exports = async (req, res) => {
  try {
    await handle(req, res, await import("@vercel/blob"));
  } catch (e) {
    console.error("Shelf", e.name);
    res.status(503).end();
  }
};
module.exports.handle = handle;
