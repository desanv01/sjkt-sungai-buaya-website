import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { projectPublishedNavigation } from "./navigation.ts";
import {
  approvedPublicDerivative,
  canPerformEditorialAction,
  isCalendarDay,
  selectPublishedRevision,
} from "./publication.ts";
import { auditedRedirects, isCanonicalPathname, legacyRoutes, resolveLegacyRedirect } from "./routes.ts";

test("all audited source paths retain exactly one canonical destination and a valid parent", () => {
  const auditFile = new URL("../../../planning/SOURCE-AUDIT.md", import.meta.url);
  if (existsSync(auditFile)) {
    const audit = readFileSync(auditFile, "utf8");
    const sourcePaths = Array.from(audit.matchAll(/^\| ([a-z][a-z/-]+) \| \d+ \|/gm), (match) => match[1]);
    assert.deepEqual(legacyRoutes.map(({ sourcePath }) => sourcePath), sourcePaths);
  }
  const published = new Set(legacyRoutes.map(({ pathname }) => pathname));
  assert.equal(legacyRoutes.length, 21);
  assert.equal(published.size, 21);
  for (const { sourcePath, pathname, parentPathname } of legacyRoutes) {
    assert.equal(pathname, sourcePath === "utama" ? "/" : "/" + sourcePath);
    assert.equal(isCanonicalPathname(pathname), true);
    if (pathname === "/") assert.equal(parentPathname, null);
    else {
      assert.equal(parentPathname, pathname.slice(0, pathname.lastIndexOf("/")) || "/");
      assert(published.has(parentPathname));
    }
  }
  assert.equal(legacyRoutes.filter((route) => route.kind === "activity").length, 12);
  assert.equal(resolveLegacyRedirect("/utama", auditedRedirects, published, new Set()), "/");
  assert.equal(resolveLegacyRedirect("/utama", auditedRedirects, new Set(), new Set()), undefined);
  assert.equal(resolveLegacyRedirect("/utama", auditedRedirects, published, new Set(["/utama"])), undefined);
  assert.equal(resolveLegacyRedirect("/old", [
    { fromPathname: "/old", toPathname: "/aktiviti" },
    { fromPathname: "/aktiviti", toPathname: "/" },
  ], published, new Set()), undefined);
  assert.equal(isCanonicalPathname("//other.example/path"), false);
});

test("contributors cannot release and publisher grants stay within record scope", () => {
  const contributor = {
    role: "contributor",
    mayCreateDrafts: true,
    assignedRecordIds: new Set(["page-a"]),
  };
  const publisher = { ...contributor, role: "publisher" };
  const owner = { ...contributor, role: "owner" };
  const assignedPage = { id: "page-a", kind: "content" };
  const unassignedPage = { id: "page-b", kind: "content" };
  const navigation = { id: "page-a", kind: "navigation" };
  assert.equal(canPerformEditorialAction(null, "preview-draft", assignedPage), false);
  assert.equal(canPerformEditorialAction(contributor, "upload-private"), true);
  const editor = { ...contributor, mayCreateDrafts: false };
  assert.equal(canPerformEditorialAction(editor, "upload-private", assignedPage), true);
  assert.equal(canPerformEditorialAction(editor, "upload-private", unassignedPage), false);
  assert.equal(canPerformEditorialAction(editor, "create-draft"), false);
  assert.equal(canPerformEditorialAction({ ...contributor, assignedRecordIds: new Set() }, "upload-private"), false);
  assert.equal(canPerformEditorialAction(contributor, "preview-draft", assignedPage), true);
  assert.equal(canPerformEditorialAction(contributor, "preview-draft", unassignedPage), false);
  for (const action of ["publish", "schedule", "unpublish", "restore"]) {
    assert.equal(canPerformEditorialAction(contributor, action, assignedPage), false);
    assert.equal(canPerformEditorialAction(publisher, action, unassignedPage), false);
    assert.equal(canPerformEditorialAction(publisher, action, assignedPage), true);
  }
  assert.equal(canPerformEditorialAction(publisher, "publish", navigation), false);
  assert.equal(canPerformEditorialAction(owner, "publish", navigation), true);
  assert.equal(canPerformEditorialAction(owner, "preview-draft"), false);
  assert.equal(canPerformEditorialAction(publisher, "manage-site"), false);
  assert.equal(canPerformEditorialAction(owner, "manage-site"), true);
});

test("scheduled publication pins a revision and cannot disclose a draft or another record", () => {
  const record = {
    id: "page-a",
    draftRevisionId: "working",
    published: { revisionId: "live", startsAt: "2026-01-01T00:00:00Z" },
    scheduled: {
      revisionId: "approved",
      startsAt: "2026-02-01T08:00:00+08:00",
      endsAt: "2026-03-01T00:00:00Z",
    },
  };
  const wrongRecord = { id: "approved", recordId: "page-b" };
  const revisions = [wrongRecord, ...["live", "approved", "working"].map((id) => ({ id, recordId: record.id }))];
  const start = Date.parse("2026-02-01T00:00:00Z");
  const end = Date.parse(record.scheduled.endsAt);
  assert.equal(selectPublishedRevision(record, revisions, start - 1)?.id, "live");
  assert.equal(selectPublishedRevision(record, revisions, start)?.id, "approved");
  assert.equal(selectPublishedRevision(record, revisions, end), undefined);
  assert.equal(selectPublishedRevision(record, [wrongRecord], start), undefined);
  assert.equal(selectPublishedRevision({ id: record.id, draftRevisionId: "working" }, revisions, start), undefined);
  assert.equal(isCalendarDay("2026-02-29"), false);
  assert.equal(isCalendarDay("2028-02-29"), true);
});

test("shared binary does not confer a public derivative on restricted assets or placements", () => {
  const asset = {
    id: "approved",
    binaryId: "same-bytes",
    rights: "cleared",
    delivery: { visibility: "public", approvedDerivativeId: "rendition" },
  };
  const placement = { id: "placement", role: "gallery-slide", assetId: asset.id, visibility: "public" };
  assert.equal(approvedPublicDerivative(asset, placement), "rendition");
  assert.equal(approvedPublicDerivative(asset, { ...placement, visibility: "private" }), undefined);
  assert.equal(approvedPublicDerivative({ ...asset, rights: "restricted" }, placement), undefined);
  assert.equal(approvedPublicDerivative({ ...asset, delivery: { visibility: "private" } }, placement), undefined);
  assert.equal(approvedPublicDerivative({ ...asset, id: "another-asset" }, placement), undefined);
});

test("published navigation preserves order and never links to unpublished pages", () => {
  const label = { ms: { text: "Sample", origin: "staff" } };
  const node = (id, pathname, children = []) => ({
    id, label, target: { kind: "internal", pathname }, children,
  });
  const menu = projectPublishedNavigation([
    node("hidden", "/hidden"),
    node("group", "/draft", [node("first", "/a"), node("second", "/b")]),
    { id: "unsafe", label, target: { kind: "external", url: "javascript:void(0)" }, children: [] },
  ], new Set(["/a", "/b"]));
  assert.deepEqual(menu.map(({ id }) => id), ["group"]);
  assert.equal(menu[0].href, undefined);
  assert.deepEqual(menu[0].children.map(({ href }) => href), ["/a", "/b"]);
});
