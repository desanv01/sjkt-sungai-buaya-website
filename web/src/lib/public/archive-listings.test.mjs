import assert from "node:assert/strict";
import test from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ArchiveListings } from "../../components/public/ArchiveListings.tsx";
import { publicSample } from "./content.ts";

const child = { pathname: "/aktiviti/lesson", parentPathname: "/aktiviti", title: "Original", date: "2026-08-01" };
const release = { pathname: child.pathname, kind: "activity", title: { ms: "Aktiviti", en: "Lesson" }, date: "2026-08-02" };
const props = {
  kind: "archive", pathname: "/aktiviti", locale: "en", home: publicSample, posts: [],
  states: new Map([[child.pathname, { state: "published", content: release }]]),
  archive: [child, { ...child, pathname: "/aktiviti/older", title: "Older", date: "2024-06-04" },
    { ...child, pathname: "/aktiviti/undated", title: "Undated", date: undefined }],
};
const render = options => renderToStaticMarkup(h(ArchiveListings, { ...props, ...options }));

test("activity parent shows one link per released child, the year filter and undated reports", () => {
  const markup = render();
  assert.match(markup, /action="\/aktiviti"/);
  assert.match(markup, /id="archive-year"/);
  assert.equal(markup.match(/href="\/aktiviti\/lesson\?lang=en"/g)?.length, 1);
  assert.match(markup, /Lesson/);
  assert.doesNotMatch(markup, /Original/);
  assert.ok(markup.indexOf("2026-08-02") < markup.indexOf("2024-06-04"));
  assert.match(markup, /Undated/);
  assert.doesNotMatch(render({ year: "2026" }), /Undated|Older/);
  assert.match(render({ year: "invalid" }), /Undated/);
});

test("ecosystem parent lists only its own published children and honors withdrawn fallback links", () => {
  const header = { pathname: "/ekosistem", kind: "ecosystem", locale: "ta" };
  const childPage = { pathname: "/ekosistem/child", parentPathname: "/ekosistem", title: "Child" };
  const markup = render({ ...header, archive: [child, childPage] });
  assert.match(markup, /href="\/ekosistem\/child\?lang=ta"/);
  assert.doesNotMatch(markup, /archive-year|aktiviti|fizikal/);
  const fallback = render({ ...header, archive: [], states: new Map([["/ekosistem/fizikal", { state: "withdrawn" }]]) });
  assert.match(fallback, /\/ekosistem\/budaya/);
  assert.doesNotMatch(fallback, /\/ekosistem\/fizikal/);
});
