import test from "node:test";
import assert from "node:assert/strict";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AlbumNavigation, galleryFilters } from "../../components/public/AlbumNavigation.tsx";
import { PortalStories } from "../../components/public/PortalStories.tsx";
import { MotionPreference } from "../../components/public/useRotation.ts";
import { albumsFor, includesAlbumDate } from "./albums.ts";
import { publicSample } from "./content.ts";
import { albumCards } from "./edition-listings.ts";
import { searchPublicPages } from "./routes.ts";

const slides = [{ id: "p1" }, { id: "p2" }];
const archive = {
  title: "Home", date: "2026-08-17", pathname: "/", sections: [{ items: [
    { id: "matrix:1", kind: "gallery", slides },
    { id: "text", kind: "text", text: "BENGKEL MATRIKS OLEH" },
    { id: "x", kind: "countdown", text: "Dated event" },
  ] }],
};
const home = { ...publicSample, seasonalGreeting: { ms: "Deepavali celebration", ta: "தீபாவளி" } };
const released = new Map([["/", { state: "published", content: {
  title: { ms: "Home" }, pathname: "/", home, archive, sections: [],
} }]]);

test("published and fallback home search links open the matched sections without inheriting the page date", () => {
  for (const routes of [new Map(), released]) {
    const search = q => searchPublicPages(q, [archive], routes, home);
    for (const term of ["Deepavali", "தீபாவளி", "celebration", "festival archive"]) {
      const results = search(term);
      assert.equal(results.length, 1);
      assert.equal(results[0].href, "/#ucapan");
      assert.match(results[0].title.en, /Festival archive/);
      assert.equal(results[0].date, undefined);
    }
    for (const term of ["matrix workshop", "Matriks "]) {
      const [result] = search(term);
      assert.equal(result.href, "/#album-matrix%3A1");
      assert.equal(result.date, undefined);
    }
    assert.equal(search("Dated event")[0].href, "/#countdown-x");
  }
  assert.deepEqual(searchPublicPages("Deepavali", [], new Map([["/", { state: "withdrawn" }]]), home), []);
  assert.deepEqual(searchPublicPages("Deepavali", [], new Map(), { ...home, seasonalGreeting: { ms: "" } }), []);
});

test("equivalent album titles retain separate origins, source order and counts; only duplicate displayed dates are hidden", () => {
  const other = { title: "Bengkel Matriks", pathname: "/aktiviti/bengkel-matriks", sections: [
    { items: [{ id: "matrix:2", kind: "gallery", slides: slides.slice().reverse() }] },
  ] };
  const albums = albumsFor([archive, other]);
  const { list, photoCount } = albumCards(albums, [], "undated", "Matrix");
  assert.equal(photoCount, 4);
  assert.deepEqual(list.map(item => item.origin), ["/", other.pathname]);
  assert.deepEqual(albums.map(item => item.gallery.slides.map(s => s.id)), [["p1", "p2"], ["p2", "p1"]]);
  for (const title of ["Farewell · 20 August 2026", "Majlis 20 OGOS 2026", "Majlis 20.08.2026"]) {
    assert.ok(includesAlbumDate(title, "2026-08-20", "20 August 2026"));
  }
  assert.equal(includesAlbumDate("PTA 2026/2027", "2026-08-20", "20 August 2026"), false);
});

test("album return and reset are distinct links with local, encoded filter state and a stable focus target", () => {
  const filters = galleryFilters("PTA & ப", "undated");
  assert.equal(new URLSearchParams(filters).get("q"), "PTA & ப");
  assert.equal(galleryFilters("", "//example.org"), "");
  const markup = renderToStaticMarkup(h(AlbumNavigation, { filters, target: "result-x:1", locale: "en" }));
  assert.ok(markup.includes('href="/galeri?q=PTA+%26+%E0%AE%AA&amp;tahun=undated&amp;lang=en#result-x%3A1"'));
  assert.ok(markup.includes('href="/galeri?lang=en"'));
});

test("both public rows have position and playback controls, respecting quiet, paused and single-item states", () => {
  const stories = ["1","2"].map(id => ({ href: "/item-" + id, title: "Item " + id }));
  for (const category of ["news","gallery"]) {
    const render = (value, items = stories) => renderToStaticMarkup(
      h(MotionPreference.Provider, { value }, h(PortalStories, { locale: "en", title: "Test", category, stories: items })));
    assert.match(render({}), /school-rotation-progress/);
    assert.match(render({}), /school-rotation-position">1 \/ 2/);
    assert.match(render({}), /Pause/);
    for (const markup of [render({ quiet:true }), render({ stopped:true }), render({}, stories.slice(0,1))]) {
      assert.doesNotMatch(markup, /school-rotation-progress|Pause/);
    }
  }
});
