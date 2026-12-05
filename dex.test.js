const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("./api/dex");
const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
async function call(query) {
  const res = {
    code: 200,
    status(code) {
      this.code = code;
      return this;
    },
    end() {},
    json(data) {
      this.data = data;
    },
    setHeader() {},
  };
  await handler({ method: "GET", url: "/?" + query }, res);
  return res;
}
test("rejeita IDs e offsets inválidos", async () => {
  for (const q of ["mode=pages&id=../", "offset=-1"])
    assert.equal((await call(q)).code, 400);
});
test("busca em pt-br sem injeção de parâmetros", async (t) => {
  t.mock.method(global, "fetch", (url) => {
    const p = new URL(url).searchParams;
    assert.equal(p.get("availableTranslatedLanguage[]"), "pt-br");
    assert.equal(p.get("title"), "a&b");
    return Response.json({ total: 0, data: [] });
  });
  assert.equal((await call("q=a%26b")).code, 200);
});
test("verifica idioma e preserva a sequência original", async (t) => {
  let translatedLanguage = "en";
  t.mock.method(global, "fetch", (url) =>
    Response.json(
      url.includes("/chapter/")
        ? {
            data: {
              attributes: { translatedLanguage },
              relationships: [
                { type: "manga", attributes: { contentRating: "safe" } },
              ],
            },
          }
        : {
            baseUrl: "https://example.org",
            chapter: { hash: "abc", data: ["z.png", "a.jpg"] },
          },
    ),
  );
  assert.equal((await call("mode=pages&id=" + id)).code, 404);
  translatedLanguage = "pt-br";
  assert.deepEqual((await call("mode=pages&id=" + id)).data, [
    "https://example.org/data/abc/z.png",
    "https://example.org/data/abc/a.jpg",
  ]);
});
