import assert from "node:assert/strict";
import test from "node:test";
import { auditedRedirects, legacyRoutes } from "../../domain/routes.ts";
import {
  schoolPageSummary, isLegacyPublicAlias, legacyPublicDestination, publicIndexingOrigin, publicPageMetadata, schoolRobots, schoolSitemap,
  visiblePublicPathnames,
} from "./public-metadata.ts";

const env = {
  NODE_ENV: "production",
  SCHOOL_PUBLIC_INDEXING: "true",
  SCHOOL_PUBLIC_ORIGIN: "https://school.example",
};
const origin = publicIndexingOrigin("school.example", env);

test("public indexing is explicit and restricted to the approved production host", () => {
  assert.equal(origin?.origin, "https://school.example");
  assert.equal(publicIndexingOrigin("SCHOOL.EXAMPLE", env)?.origin, origin.origin);
  for (const [host, override] of [
    [null, {}],
    ["preview.example", {}],
    ["127.0.0.1:3300", {}],
    ["school.example", { NODE_ENV: "development" }],
    ["school.example", { SCHOOL_PUBLIC_INDEXING: "false" }],
    ["school.example", { VERCEL_ENV: "preview" }],
    ["school.example", { SCHOOL_TEACHER_PREVIEW_DEV: "1" }],
    ["school.example", { SCHOOL_PUBLIC_ORIGIN: "http://school.example" }],
    ["school.example", { SCHOOL_PUBLIC_ORIGIN: "https://school.example/private" }],
    ["school.example", { SCHOOL_PUBLIC_ORIGIN: "https://name:secret@school.example" }],
    ["127.0.0.1", { SCHOOL_PUBLIC_ORIGIN: "https://127.0.0.1" }],
  ]) assert.equal(publicIndexingOrigin(host, { ...env, ...override }), undefined);
});

test("all 21 audited pages retain one canonical path and aliases resolve to visible targets", () => {
  assert.equal(legacyRoutes.length, 21);
  const index = new Map();
  const visible = visiblePublicPathnames(index, []);
  for (const { sourcePath, pathname } of legacyRoutes) {
    const previous = "/" + sourcePath;
    assert(visible.has(pathname), pathname);
    if (previous === pathname) {
      assert(!isLegacyPublicAlias(previous), previous);
    } else {
      assert(isLegacyPublicAlias(previous), previous);
      assert.equal(legacyPublicDestination(previous, index, []), pathname);
      assert(!visible.has(previous));
    }
  }
  assert.deepEqual(auditedRedirects, [{ fromPathname: "/utama", toPathname: "/" }]);
  assert.equal(legacyPublicDestination("/takwim", index, []), "/kalendar");
  assert.equal(legacyPublicDestination("/hubungi", index, []), "/direktori");
  assert.equal(legacyPublicDestination("/utama", new Map([["/", { state: "withdrawn" }]]), []), undefined);
});

test("sitemap includes published and archive-only paths and honors withdrawal", () => {
  const replacement = "/aktiviti/siaran-baharu";
  const old = "/aktiviti/bengkel-matriks";
  const fallback = "/aktiviti/arkib-baharu";
  const index = new Map([
    [old, { state: "withdrawn", replacementPath: replacement }],
    [replacement, { state: "published", content: { kind: "activity", pathname: replacement, sections: [] } }],
    ["/staff/preview", { state: "published", content: { kind: "page", pathname: "/staff/preview", sections: [] } }],
  ]);
  const rows = schoolSitemap(origin, index, [
    { pathname: fallback, sections: [] },
    { pathname: old, sections: [] },
  ]);
  const urls = rows.map(({ url }) => url);
  assert.equal(new Set(urls).size, urls.length);
  for (const pathname of ["/", "/ekosistem/fizikal", replacement, fallback]) {
    assert(urls.includes("https://school.example" + pathname), pathname);
    assert(urls.includes("https://school.example" + pathname + "?lang=ta"), pathname);
    assert(urls.includes("https://school.example" + pathname + "?lang=en"), pathname);
  }
  for (const pathname of [old, "/carian", "/utama", "/takwim", "/hubungi", "/staff/preview", "/aktiviti/draf"]) {
    assert(!urls.includes("https://school.example" + pathname), pathname);
  }
  assert.deepEqual(schoolSitemap(undefined, index, []), []);
});

test("page descriptions and social cards use the selected language and supplied name", () => {
  const school = { ms: "Sekolah", en: "School", ta: "பள்ளி" };
  for (const [locale, label] of [["ms", "Pengumuman"], ["en", "Announcements"], ["ta", "அறிவிப்புகள்"]]) {
    const home = schoolPageSummary(school, locale);
    assert.equal(home.title, school[locale]);
    assert(home.description.includes(label));
    assert.equal(home.openGraph.description, home.description);
    assert.equal(home.openGraph.locale, locale + "_MY");
    const page = schoolPageSummary(school, locale, label);
    assert.equal(page.openGraph.title, label + " | " + school[locale]);
    assert.equal(page.openGraph.siteName, school[locale]);
  }
});

test("canonical variants match sitemap alternates and crawler rules", () => {
  const route = "/ekosistem/budaya";
  const ms = "https://school.example" + route;
  const ta = ms + "?lang=ta";
  assert.deepEqual(publicPageMetadata(origin, route, "ta"), {
    alternates: { canonical: ta, languages: { ms, en: ms + "?lang=en", ta, "x-default": ms } },
  });
  assert.equal(publicPageMetadata(origin, route, "ms").alternates.canonical, ms);
  for (const pathname of ["/carian", "/admin/login", "/staff/preview", "/api/school-content", "/utama"]) {
    assert.equal(publicPageMetadata(origin, pathname, "ms").robots.index, false);
  }
  assert.equal(publicPageMetadata(undefined, route, "ms").robots.index, false);
  assert.deepEqual(schoolRobots(undefined), { rules: { userAgent: "*", disallow: "/" } });
  const robots = schoolRobots(origin);
  assert.equal(robots.sitemap, "https://school.example/sitemap.xml");
  for (const pathway of ["/admin", "/staff", "/api", "/carian"]) assert(robots.rules.disallow.includes(pathway));
});
