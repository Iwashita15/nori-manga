const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const rel = (item, type) => item.relationships.filter((r) => r.type === type);
async function dex(path) {
  const r = await fetch("https://api.mangadex.org/" + path, {
    signal: AbortSignal.timeout(12000),
    headers: { "User-Agent": "NoriManga/1.0" },
  });
  if (!r.ok) throw Error("MangaDex HTTP " + r.status);
  return r.json();
}
module.exports = async (req, res) => {
  const p = new URL(req.url, "https://localhost").searchParams;
  const offset = Number(p.get("offset")),
    id = p.get("id"),
    mode = p.get("mode") || "books";
  if (
    req.method !== "GET" ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset >= 10000 ||
    (mode !== "books" && !uuid.test(id))
  )
    return res.status(400).end();
  try {
    let body;
    if (mode === "books") {
      const q = (p.get("q") || "").trim().slice(0, 120);
      const order = q
        ? "relevance"
        : p.get("sort") === "recent"
          ? "latestUploadedChapter"
          : "followedCount";
      const r = await dex(
        "manga?availableTranslatedLanguage[]=pt-br&hasAvailableChapters=true&contentRating[]=safe&includes[]=cover_art&limit=24&offset=" +
          offset +
          "&order[" +
          order +
          "]=desc" +
          (q ? "&title=" + encodeURIComponent(q) : ""),
      );
      body = {
        total: Math.min(r.total, 10000),
        items: r.data.map((m) => {
          const a = m.attributes,
            f = rel(m, "cover_art")[0]?.attributes?.fileName;
          return {
            id: m.id,
            title:
              a.title["pt-br"] ||
              a.altTitles.find((t) => t["pt-br"])?.["pt-br"] ||
              a.title.en ||
              Object.values(a.title)[0],
            year: a.year,
            status: {
              ongoing: "Em publicação",
              completed: "Concluído",
              hiatus: "Em pausa",
              cancelled: "Cancelado",
            }[a.status],
            description: a.description["pt-br"]?.slice(0, 650),
            cover: f
              ? "https://uploads.mangadex.org/covers/" +
                m.id +
                "/" +
                encodeURIComponent(f) +
                ".512.jpg"
              : null,
          };
        }),
      };
    } else if (mode === "chapters") {
      const r = await dex(
        "manga/" +
          id +
          "/feed?translatedLanguage[]=pt-br&includes[]=scanlation_group&contentRating[]=safe&order[chapter]=asc&limit=500&offset=" +
          offset,
      );
      body = {
        total: Math.min(r.total, 10000),
        items: r.data.map((c) => ({
          id: c.id,
          num: c.attributes.chapter,
          vol: c.attributes.volume,
          title: c.attributes.title,
          external: !!c.attributes.externalUrl || !c.attributes.pages,
          group:
            rel(c, "scanlation_group")
              .map((g) => g.attributes?.name)
              .join(" + ") || "Sem grupo informado",
        })),
      };
    } else if (mode === "pages") {
      const { data: c } = await dex("chapter/" + id + "?includes[]=manga");
      if (
        c.attributes.translatedLanguage !== "pt-br" ||
        c.attributes.externalUrl ||
        rel(c, "manga")[0]?.attributes?.contentRating !== "safe"
      )
        return res.status(404).end();
      const { baseUrl, chapter } = await dex(
        "at-home/server/" + id + "?forcePort443=true",
      );
      body = chapter.data.map(
        (f) => baseUrl + "/data/" + chapter.hash + "/" + encodeURIComponent(f),
      );
    } else return res.status(400).end();
    res.setHeader(
      "Cache-Control",
      mode === "pages" ? "no-store" : "public, s-maxage=300",
    );
    res.json(body);
  } catch (e) {
    console.warn(e.message);
    res.status(502).json({ error: e.message });
  }
};
