const test = require("node:test"),
  assert = require("node:assert/strict");
const { handle } = require("./api/shelf");
test("anonymous devices share progress, reject stale writes and keep stars independent", async () => {
  const password = "sample test password";
  let state = {
    auth: {
      salt: "test",
      hash: require("crypto").scryptSync(password, "test", 64).toString("hex"),
      key: "test",
    },
    items: {},
  };
  let version = 1;
  const blob = {
    get: async () => ({
      stream: Response.json(state).body,
      blob: { etag: String(version) },
    }),
    put: async (_, s, o) => {
      assert.equal(o.ifMatch, String(version++));
      state = JSON.parse(s);
    },
  };
  async function call(body, cookie) {
    const res = {
      setHeader(k, v) {
        if (k === "Set-Cookie") this.cookie = v.split(";")[0].split("=")[1];
      },
      status(n) {
        this.code = n;
        return this;
      },
      end() {},
      json(data) {
        this.data = data;
      },
    };
    await handle(
      {
        method: body ? "POST" : "GET",
        headers: { "content-type": "application/json" },
        cookies: { "__Host-nori": cookie },
        body,
      },
      res,
      blob,
    );
    return res;
  }
  const a = undefined,
    b = undefined;
  const book = { id: "a".repeat(36), title: "test" },
    chapter = { id: "b".repeat(36) };
  await call({ updates: [{ book, chapter, page: 14, at: 300 }] }, a);
  await call(
    {
      updates: [
        { book, favorite: true, at: 200 },
        { book, chapter, page: 1, at: 20 },
      ],
    },
    b,
  );
  const row = (await call(null, a)).data.items[0];
  assert.equal(row.page, 14);
  assert.equal(row.favorite, true);
  assert.equal((await call()).data.auth, undefined);
  assert.equal((await call({ password: "wrong" })).code, 400);
  assert.equal(
    (
      await call({
        updates: [
          {
            book: { ...book, cover: "https://example.org" },
            favorite: true,
            at: 400,
          },
        ],
      })
    ).code,
    400,
  );
});
