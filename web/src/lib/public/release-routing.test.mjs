import assert from "node:assert/strict";
import test from "node:test";
import { effectiveArchive } from "./release-routing.ts";
import { findPublicPage, searchPublicPages } from "./routes.ts";

const legacy = {
  id: "page:sejarah",
  pathname: "/sejarah",
  title: "Tajuk arkib lama",
  parentPathname: null,
  sections: [{
    id: "archive-section",
    position: 1,
    anchors: [],
    items: [{ id: "source-text", kind: "text", lang: "ms", order: 1, tag: "p", text: "Badan arkib terdahulu" }],
  }],
};
const unmanaged = { ...legacy, id: "page:ekosistem", pathname: "/ekosistem" };

const entry = {
  pathname: "/sejarah",
  kind: "page",
  title: { ms: "Tajuk selepas terbit" },
  sections: [{ ms: "Badan halaman baharu" }],
};

test("a published replacement owns its legacy path; baseline body and media scope do not survive", () => {
  const index = new Map([[legacy.pathname, { state: "published", content: entry }]]);
  const archive = effectiveArchive(index, [legacy, unmanaged]);
  assert.deepEqual(archive.map(({ pathname }) => pathname), [unmanaged.pathname]);
  assert.deepEqual(searchPublicPages("terdahulu", archive, index).map(({ href }) => href), [unmanaged.pathname]);
  assert.deepEqual(searchPublicPages("halaman baharu", archive, index).map(({ href }) => href), [legacy.pathname]);
});

test("an approved archive-only page is directly resolvable and disappears from search when withdrawn", () => {
  const article = { ...legacy, pathname: "/aktiviti/aktiviti-arkib-baru", title: "Kata kunci ujian arkib", parentPathname: "/aktiviti" };
  assert.equal(findPublicPage("aktiviti/aktiviti-arkib-baru"), undefined);
  assert.deepEqual(findPublicPage("aktiviti/aktiviti-arkib-baru", [article]), {
    kind: "source",
    title: { ms: article.title },
  });
  assert.equal(searchPublicPages("kata kunci ujian arkib", [article])[0]?.href, article.pathname);
  const withdrawn = new Map([[article.pathname, { state: "withdrawn" }]]);
  const visible = effectiveArchive(withdrawn, [article]);
  assert.equal(findPublicPage("aktiviti/aktiviti-arkib-baru", visible), undefined);
  assert.deepEqual(searchPublicPages("kata kunci ujian arkib", visible, withdrawn), []);
});

test("an adopted archive is shown from the eligible CMS publication", () => {
  const changed = { ...legacy, title: "Tajuk arkib disunting" };
  const index = new Map([[legacy.pathname, { state: "published", content: { ...entry, archive: changed } }]]);
  const archive = effectiveArchive(index, [legacy]);
  assert.equal(archive[0], changed);
  assert.equal(searchPublicPages("arkib disunting", archive, index)[0]?.title.ms, changed.title);
});
