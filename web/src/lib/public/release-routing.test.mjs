import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { effectiveArchive, homeArchiveAssetNames } from "./release-routing.ts";
import { useLocalTeacherPreviewBaseline } from "../../cms-settings.ts";
import { publicSample } from "./content.ts";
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

test("transcript search indexes only exact bindings on effective released placements", () => {
  const picture = (digit) => ({ src: "/school-media/archive/" + digit.repeat(64) + ".webp", width: 10, height: 10 });
  const oldPhoto = picture("a");
  const placementKey = "artwork-" + createHash("sha256").update("school-artwork-placement:v1\0" + "fixture-placement").digest("hex");
  const artwork = new Map([[placementKey, {
    placementKey, src: oldPhoto.src, partial: false,
    passages: [{ lang: "ms", role: "text", text: "Synthetic transcript marker" }],
  }]]);
  const withImage = (image) => ({
    ...legacy,
    sections: [{
      ...legacy.sections[0],
      items: [{ id: "fixture-placement", kind: "inline", order: 0, position: 0, image: { ...image, variants: [image] } }],
    }],
  });
  const baseline = [withImage(oldPhoto)];
  const search = (index) => searchPublicPages("synthetic transcript marker", baseline, index, publicSample, artwork);
  assert.equal(search(new Map()).length, 1);
  assert.equal(search(new Map([[legacy.pathname, { state: "published", content: entry }]])).length, 0);
  assert.equal(search(new Map([[legacy.pathname, { state: "withdrawn" }]])).length, 0);
  const released = (archive) => new Map([[legacy.pathname, { state: "published", content: { ...entry, archive } }]]);
  assert.equal(search(released(withImage(picture("b")))).length, 0);
  assert.equal(search(released(withImage(oldPhoto))).length, 1);
});

test("home-only archive media follow the rendered homepage and explicit empty photos", () => {
  const mountedAsset = "a".repeat(64) + ".webp";
  const nextAsset = "b".repeat(64) + ".webp";
  const media = (name) => ({ src: "/school-media/archive/" + name, width: 10, height: 10, alt: "Synthetic image" });
  const mounted = { ...publicSample, activity: { ...publicSample.activity, photos: [media(mountedAsset)] } };
  const released = (photos) => new Map([["/", {
    state: "published", content: { ...entry, pathname: "/", home: { ...mounted, activity: { ...mounted.activity, photos } } },
  }]]);
  assert.deepEqual(homeArchiveAssetNames(new Map(), mounted), [mountedAsset]);
  assert.deepEqual(homeArchiveAssetNames(released([media(nextAsset)]), mounted), [nextAsset]);
  assert.deepEqual(homeArchiveAssetNames(released([]), mounted), []);
  assert.deepEqual(homeArchiveAssetNames(new Map([["/", { state: "withdrawn" }]]), mounted), []);
});

test("the teacher fixture override is limited to loopback development", () => {
  const oldMode = process.env.NODE_ENV;
  const oldFlag = process.env.SCHOOL_TEACHER_PREVIEW_DEV;
  const settings = {
    origin: "http://127.0.0.1:3300",
    databaseUrl: "postgresql://127.0.0.1/synthetic",
    s3: { endpoint: "http://127.0.0.1:38333" },
  };
  try {
    process.env.SCHOOL_TEACHER_PREVIEW_DEV = "1";
    process.env.NODE_ENV = "production";
    assert.equal(useLocalTeacherPreviewBaseline(settings), false);
    process.env.NODE_ENV = "development";
    assert.equal(useLocalTeacherPreviewBaseline(settings), true);
    assert.equal(useLocalTeacherPreviewBaseline({ ...settings, origin: "https://fixture.example.invalid" }), false);
    assert.equal(useLocalTeacherPreviewBaseline({ ...settings, databaseUrl: "postgresql://db.example.invalid/fixture" }), false);
  } finally {
    if (oldMode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldMode;
    if (oldFlag === undefined) delete process.env.SCHOOL_TEACHER_PREVIEW_DEV;
    else process.env.SCHOOL_TEACHER_PREVIEW_DEV = oldFlag;
  }
});
