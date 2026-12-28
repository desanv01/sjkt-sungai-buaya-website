import assert from "node:assert/strict";
import test from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EditionLinks, EditionNoticeRows } from "../../components/public/EditionLinks.tsx";
import { PortalStories } from "../../components/public/PortalStories.tsx";
import { albumCards, editionListings, orderedStories } from "./edition-listings.ts";

const post = (id, category, date, until = "") => ({
  id, category, date, until, title: { ms: "Tajuk " + id, en: "Title " + id, ta: "தலைப்பு " + id },
  body: { ms: "Full text" }, pdf: "private.pdf", photos: [],
});
const album = {
  ...post("pictures", "gallery", "2027-02-03"),
  photos: [{ src: "/cover.webp" }, { src: "/second.webp" }],
};
const posts = [
  post("earlier", "notice", "2026-12-01", "2026-12-23"), album, post("story", "news", "2026-11-05"),
  post("pin", "notice", "2026-12-25", "2026-12-31"), post("plain", "notice", "2026-12-20"),
];

test("priority is inclusive, stable and does not hide older posts or mutate the board", () => {
  const ids = today => orderedStories(posts, today).map(post => post.id);
  const usual = ["earlier", "pictures", "story", "pin", "plain"];
  assert.deepEqual(ids("2026-12-24"), usual);
  assert.deepEqual(ids("2026-12-25"), ["pin", "earlier", "pictures", "story", "plain"]);
  assert.deepEqual(ids("2026-12-31"), ids("2026-12-25"));
  assert.deepEqual(ids("2027-01-01"), usual);
  assert.deepEqual(posts.map(post => post.id), usual);
  const news = editionListings(posts, "news");
  assert.deepEqual(news.map(item => [item.href, item.date]), [["/khabar/story", "2026-11-05"]]);
  assert.doesNotMatch(JSON.stringify(news), /private\.pdf|Full text/);
});

test("album filters include edition years, multilingual titles and exact counts, preserving legacy links and order", () => {
  const archive = ["first", "second"].map(key => ({
    key, title: "School " + key, date: "2025-09-02", gallery: { slides: [{}, {}, {}] },
  }));
  const all = albumCards(archive, posts, "", "");
  assert.deepEqual(all.years, ["2027", "2025"]);
  assert.deepEqual(all.list.map(item => item.href), ["/khabar/pictures", "/galeri?album=first", "/galeri?album=second"]);
  assert.equal(all.photoCount, 8);
  assert.equal(all.list[0].cover.src, "/cover.webp");
  for (const q of ["Title PIC", "தலைப்பு", "tajuk"]) {
    const match = albumCards(archive, posts, "2027", q);
    assert.equal(match.list.length, 1);
    assert.equal(match.photoCount, 2);
  }
  assert.equal(albumCards(archive, posts, "2025", "pictures").photoCount, 0);
  assert.equal(albumCards([{ ...archive[0], title: "Sejarah Sekolah" }], [], "", "school history").photoCount, 3);
  const withdrawn = albumCards(archive, [], "", "");
  assert.deepEqual(withdrawn.years, ["2025"]);
  assert.equal(withdrawn.photoCount, 6);
  assert.doesNotMatch(JSON.stringify(withdrawn), /khabar|cover\.webp/);
});

test("homepage editions link notices, text-only news and galleries, with equivalent preview headings and withdrawal", () => {
  const render = (stories, select) => renderToStaticMarkup(
    h(EditionLinks.Provider, { value: { stories, select } },
      h("ul", null, h(EditionNoticeRows, { locale: "en" })),
      h(PortalStories, { category: "news", stories: [], locale: "ta", title: "News" }),
      h(PortalStories, { category: "gallery", stories: [], locale: "ms", title: "Activities" }),
    ),
  );
  // A gallery being drafted can have no image yet. The album test above covers published artwork.
  const stories = orderedStories(posts.map(item => ({ ...item, photos: [] })), "2026-12-26");
  for (const markup of [render(stories), render(stories, () => {})]) {
    assert.match(markup, /href="\/khabar\/pin\?lang=en"/);
    assert.ok(markup.indexOf("Title pin") < markup.indexOf("Title earlier"));
    assert.match(markup, /href="\/khabar\/story\?lang=ta"/);
    assert.match(markup, /தலைப்பு story/);
    assert.match(markup, /href="\/khabar\/pictures"/);
    assert.match(markup, /Tajuk pictures/);
    assert.doesNotMatch(markup, /second\.webp|private\.pdf|Full text/);
  }
  assert.doesNotMatch(render([]), /khabar|cover\.webp/);
});
