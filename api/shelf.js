const {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
  scryptSync,
} = require("node:crypto");
const activation =
  "18ee57beed1736abd923ba17615b5f3b0fdbb29c888311786418600f777bfb13";
const file = "shelf.json";
const digest = (s) => createHash("sha256").update(s).digest("hex");
const equal = (a, b) =>
  timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
const password = (s, salt) => scryptSync(s, salt, 64).toString("hex");
const sign = (expiry, key) =>
  createHmac("sha256", key).update(expiry).digest("hex");
const cookie = (res, value, age) =>
  res.setHeader(
    "Set-Cookie",
    "__Host-nori=" +
      value +
      "; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
      age,
  );
const id = /^[0-9a-f-]{36}$/;
function merge(state, updates) {
  if (!Array.isArray(updates) || updates.length > 100) throw Error();
  for (const u of updates) {
    const b = u.book;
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
        Object.assign(row, { chapter: u.chapter, page: u.page, time: u.at });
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
  if (data.logout) {
    cookie(res, "", 0);
    return res.json({});
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const result = await blob.get(file, { access: "private", useCache: false });
    const state = result
      ? await new Response(result.stream).json()
      : { items: {} };
    const login =
      typeof data.password === "string" && data.password.length <= 200;
    let initialize = false;
    if (!state.auth) {
      if (!post) return res.json({ setup: true });
      if (
        !login ||
        data.password.length < 12 ||
        !equal(digest(String(data.code)), activation)
      )
        return res.status(401).end();
      const salt = randomBytes(16).toString("hex");
      state.auth = {
        salt,
        hash: password(data.password, salt),
        key: randomBytes(32).toString("hex"),
      };
      initialize = true;
    } else if (login) {
      if (!equal(password(data.password, state.auth.salt), state.auth.hash))
        return res.status(401).end();
    } else {
      const [expiry, sig] = (req.cookies?.["__Host-nori"] || "").split(".");
      if (
        !(Number(expiry) > Date.now()) ||
        !equal(sig || "", sign(expiry, state.auth.key))
      )
        return post ? res.status(401).end() : res.json({ locked: true });
    }
    if (initialize || data.updates) {
      if (data.updates)
        try {
          merge(state, data.updates);
        } catch {
          return res.status(400).end();
        }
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
    if (login) {
      const age = 60 * 60 * 24 * 90,
        expiry = String(Date.now() + age * 1000);
      cookie(res, expiry + "." + sign(expiry, state.auth.key), age);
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
