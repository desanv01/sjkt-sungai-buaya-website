import assert from "node:assert/strict";
import test from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { albumsFor } from "./albums.ts";
import { albumCards } from "./edition-listings.ts";
import { archiveDateNote, archiveFragment, countdownAnchor, galleryAnchor, hasArchivedContact, noticeDestinations } from "./archive-links.ts";
import { localizedHref } from "./content.ts";
import { schoolDefaults } from "../../domain/school-settings.ts";
import { SchoolContact } from "../../components/public/SchoolContact.tsx";
import { SchoolSettingsProvider } from "../../components/public/SchoolSettings.tsx";

const gallery = id => ({ id, kind: "gallery", slides: [{}, {}] });
const text = text => ({ kind: "text", text });
const report = (pathname, items) => ({ pathname, title: "School", date: "2026-08-17", sections: [{ items }] });

test("album dates come from individual captions, with no guessed date for a school year, incomplete or invalid date", () => {
  const titles = ["A 20 OGOS 2026", "B 28 Ogos 2026", "C 29.10.2026", "D 24.10.2026",
    "PTA 2026/2027", "E 31.02.2026", "F 29.10", "G"];
  const page = report("/", titles.flatMap((caption, i) => [gallery("album:" + i), text(caption)]));
  const albums = albumsFor([page]);
  assert.deepEqual(albums.map(item => item.title), titles);
  assert.deepEqual(albums.map(item => item.date), ["2026-08-20", "2026-08-28", "2026-10-29", "2026-10-24",
    undefined, undefined, undefined, undefined]);
  const all = albumCards(albums, [], "", "");
  const dated = albumCards(albums, [], "2026", "");
  const unknown = albumCards(albums, [], "undated", "");
  assert.equal(all.undated, 4);
  assert.equal(all.photoCount, 16);
  assert.equal(unknown.photoCount, 8);
  assert.equal(all.photoCount, dated.photoCount + unknown.photoCount);
  assert.equal(albumCards(albums, [], "undated", "pta ").photoCount, 2);
  assert.equal(albumsFor([report("/aktiviti/workshop", [gallery("w")])])[0].date, undefined);
  assert.equal(albumsFor([report("/aktiviti/workshop", [text("Pada 17 OGOS 2026"), gallery("w")])])[0].date, "2026-08-17");
  assert.equal(albumsFor([report("/pibg", [gallery("p1"), gallery("p2")])])[0].date, undefined);
  assert.equal(albumsFor([report("/", [gallery("a")])])[0].date, undefined);
});

test("only a unique, released countdown gives a notice its destination, never an inferred event time", () => {
  const notice = { id: "welcome", year: 2026, title: { ms: "Majlis 2026" } };
  const widget = { id: "source:1", kind: "countdown", text: "MAJLIS   2026", at: "2026-11-26T19:12:00+08:00" };
  const archive = report("/", [widget]);
  const [linked] = noticeDestinations([notice], archive);
  assert.equal(linked.date, undefined);
  assert.equal(linked.href, "/" + archiveFragment(countdownAnchor(widget.id)));
  assert.equal(localizedHref(linked.href, "en"), "/?lang=en#countdown-source%3A1");
  assert.equal(localizedHref("/pibg" + archiveFragment(galleryAnchor("g:1")), "ta"), "/pibg?lang=ta#album-g%3A1");
  assert.equal(notice.href, undefined);
  assert.equal(noticeDestinations([notice])[0].href, undefined);
  assert.equal(noticeDestinations([notice], report("/", [widget, widget]))[0].href, undefined);
  assert.equal(noticeDestinations([{ ...notice, href: "/source" }], archive)[0].href, "/source");
});

test("date warnings are attached to the disputed text only and disappear after correction", () => {
  const carnival = { id: "page:aktiviti/karnival-pendidikan" };
  const original = text("14 SEPTEMBER 2026(Sabtu)");
  const note = archiveDateNote(carnival, original);
  assert.match(note.en, /Monday/);
  assert.ok(note.ta && note.ms);
  assert.equal(original.text, "14 SEPTEMBER 2026(Sabtu)");
  assert.equal(archiveDateNote(carnival, text("14 SEPTEMBER 2026 (Isnin)")), undefined);
  assert.equal(archiveDateNote({ id: "other" }, original), undefined);
  assert.ok(archiveDateNote({ id: "page:aktiviti/perbingan-dgn-pengawas" }, text("Pada ........ Guru")));
});

test("directory and footer use the same published school contacts and never infer office details from staff", () => {
  const render = (settings, directory) => renderToStaticMarkup(h(SchoolSettingsProvider,
    { initial: settings, today: "2026-12-12" }, h(SchoolContact, { locale: "en", directory })));
  assert.ok(hasArchivedContact([text("TEL:000-0000000")]));
  assert.doesNotMatch(render(schoolDefaults, true), /tel:|mailto:/);
  const published = { ...schoolDefaults, phone: "+60 00-0000", email: "office@example.org", address: "Office",
    map: "https://maps.google.com/", social: { ...schoolDefaults.social, YouTube: "https://youtube.com/example" } };
  for (const directory of [true, false]) {
    const output = render(published, directory);
    for (const expected of ["tel:+60000000", "mailto:office@example.org", "Office", published.map, published.social.YouTube]) {
      assert.ok(output.includes(expected));
    }
  }
});
