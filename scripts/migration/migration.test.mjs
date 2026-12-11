import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { delimiter, dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { transcriptPassageDigest, transcriptPlacementKey } from "./artwork/project-transcripts.mjs";

const scripts = fileURLToPath(new URL("./", import.meta.url));
const project = fileURLToPath(new URL("../../", import.meta.url));
const webRequire = createRequire(new URL("../../web/package.json", import.meta.url));
const runProcess = promisify(execFile);
const sha = (value) => createHash("sha256").update(value).digest("hex");
const json = (value) => JSON.stringify(value) + "\n";
const expectedAlt = "Petak biru dan hijau dalam rajah contoh.";
const passage = { order: 1, lang: "ms", role: "heading", text: "Rajah contoh" };

const homeId = "page:demo-home";
const childId = "page:demo-gallery";
const sectionId = childId + ":section:example";
const galleryId = sectionId + ":gallery:example";
const firstId = galleryId + ":slide:001";
const secondId = galleryId + ":slide:002";
const inlineId = sectionId + ":inline:001";
const assetRefs = ["asset-ref:example-a", "asset-ref:example-b", "asset-ref:example-c"];

function inventoryFixture() {
  const slide = (sourceId, assetRef, position, caption) => ({
    sourceId, sectionId, galleryId, assetRef, position, kind: "slide", alt: "Carousel image", caption,
  });
  const first = slide(firstId, assetRefs[0], 1, "Kapsyen contoh A");
  const second = slide(secondId, assetRefs[1], 2, "Kapsyen contoh B");
  const section = {
    sourceId: sectionId, position: 1,
    text: [{ domPosition: 10, tag: "h2", declaredLang: "ms", text: "Galeri contoh" }],
    placements: [{
      sourceId: inlineId, sectionId, assetRef: assetRefs[2], kind: "inline", position: 1, domPosition: 30,
    }],
    galleries: [{ sourceId: galleryId, sectionId, position: 1, domPosition: 20, slides: [first, second] }],
    widgets: [], links: [],
  };
  return {
    schemaVersion: 1,
    counts: { pages: 2, sections: 1, galleries: 1, slides: 2, inline: 1, background: 0, widgets: 0, video: 0, links: 0 },
    assetReferences: assetRefs.map((sourceId, index) => ({
      sourceId, placementIds: [[firstId], [secondId], [inlineId]][index],
    })),
    pages: [
      { sourceId: homeId, publishedRoute: "demo-home", proposedTarget: "/", position: 1, parentId: null,
        visibility: "published", snapshot: { scope: "published-anonymous" },
        navigation: [{ route: "demo-home", label: "Contoh" }], sections: [] },
      { sourceId: childId, publishedRoute: "demo-gallery", proposedTarget: "/demo-gallery", position: 2, parentId: homeId,
        visibility: "published", snapshot: { scope: "published-anonymous" }, navigation: [], sections: [section] },
    ],
  };
}

async function createFixture(t, { imageWidth = 8 } = {}) {
  const sharp = webRequire("sharp");
  const dependencyPath = resolve(dirname(webRequire.resolve("sharp")), "../..");
  const fixtureParent = join(project, ".school-local");
  await mkdir(fixtureParent, { recursive: true });
  const root = await mkdtemp(join(fixtureParent, "migration-fixture-"));
  const fixtureDirectory = await realpath(root);
  assert.equal(dirname(fixtureDirectory), await realpath(fixtureParent));
  t.after(() => rm(fixtureDirectory, { recursive: true, force: true }));
  const full = (path) => join(root, path);
  async function write(path, body) {
    const destination = full(path);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, body);
  }
  const migration = ".school-local/migration/";
  const source = ".school-local/source/";
  const artwork = ".school-local/artwork-intake/";
  const archive = migration + "published-site.json";
  const reconciliation = migration + "reconciliation.json";
  const bound = artwork + "bound-public-projection.json";
  const alternatives = migration + "image-alternatives.json";
  const original = source + "published-images/example.png";

  for (const script of [
    "project-published-school.mjs", "inspect-published-inventory.mjs",
    "bind-image-alternatives.mjs", "bind-artwork-transcripts.mjs", "artwork/project-transcripts.mjs",
  ]) {
    const destination = full("scripts/migration/" + script);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(scripts, script), destination);
  }
  await write("web/src/domain/legacy-routes.json", json([
    { sourcePath: "demo-home", pathname: "/" }, { sourcePath: "demo-gallery", pathname: "/demo-gallery" },
  ]));

  const colors = [[20, 120, 200], [36, 162, 95], [228, 124, 60], [236, 207, 90]];
  const encode = (palette, width) => {
    const height = 6;
    const pixels = Buffer.from(Array.from({ length: width * height }, (_, i) => palette[i % palette.length]).flat());
    return sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
  };
  const [a, b] = await Promise.all([encode(colors.slice(0, 2), imageWidth), encode(colors.slice(2), 8)]);
  const greeting = "Teks contoh.\n";
  const images = assetRefs.map((assetRef, index) => ({
    assetRef, scope: "published-anonymous", file: "published-images/" + (index === 2 ? "other.png" : "example.png"),
    sha256: sha(index === 2 ? b : a), bytes: (index === 2 ? b : a).length,
  }));
  const newInventory = inventoryFixture();
  await Promise.all([
    write(source + "inventory.json", json(newInventory)),
    write(source + "published-images.json", json(images)),
    write(source + "published-sample.json", json([{ assetRef: null, scope: "round-2-published-copy",
      file: "greeting.txt", sha256: sha(greeting) }])),
    write(source + "greeting.txt", greeting),
    write(original, a),
    write(source + "published-images/other.png", b),
    write(artwork + "review-catalog.json", json({ images: [
      { sha256: sha(a), placements: [{ sourceId: firstId }, { sourceId: secondId }] },
      { sha256: sha(b), placements: [{ sourceId: inlineId }] },
    ] })),
    write(".school-local/alt-review/a.json", json([{ sha256: sha(a), altMs: expectedAlt, kind: "artwork", review: "verified" }])),
    write(".school-local/alt-review/b.json", json([{ sha256: sha(b), altMs: "", kind: "photo", review: "needs-school-review" }])),
    write(".school-local/alt-review/c.json", json([])),
    write(artwork + "manifest.json", json({ schemaVersion: 1, records: [{
      sha256: sha(a), inspection: "source-pixels", editorialStatus: "school-review", context: "school-source",
      transcriptionState: "complete-readable-content", segments: [passage],
      placements: [{ sourceId: firstId }, { sourceId: secondId }],
    }] })),
    write(artwork + "public-review.json", json({ schemaVersion: 1, records: [{
      sha256: sha(a), passages: [{ order: 1, digest: transcriptPassageDigest(passage) }], placements: [firstId],
    }] })),
  ]);

  const run = (script, ...args) => runProcess(process.execPath, ["scripts/migration/" + script, ...args], {
    cwd: root, env: { ...process.env, NODE_PATH: [dependencyPath, process.env.NODE_PATH].filter(Boolean).join(delimiter) },
  });
  const read = (path) => readFile(full(path), "utf8");
  return {
    run, full, write, read, archive, reconciliation, bound, alternatives, original, source, artwork, migration, newInventory,
  };
}

test("projection preserves order and captions, deduplicates source pixels and repairs a missing derivative", async (t) => {
  const f = await createFixture(t);
  const inspected = await f.run("inspect-published-inventory.mjs", f.source + "inventory.json");
  assert.equal(JSON.parse(inspected.stdout).mediaReferences, 3);

  await f.run("project-published-school.mjs");
  const firstProjection = await f.read(f.archive);
  const firstReport = await f.read(f.reconciliation);
  const result = JSON.parse(firstProjection);
  const section = result.pages[1].sections[0];
  assert.deepEqual(result.pages.map(({ pathname }) => pathname), ["/", "/demo-gallery"]);
  assert.equal(result.pages[1].parentPathname, "/");
  assert.deepEqual(section.items.map(({ kind, order }) => [kind, order]), [["text", 10], ["gallery", 20], ["inline", 30]]);
  const [first, second] = section.items[1].slides;
  assert.deepEqual([first.id, second.id], [firstId, secondId]);
  assert.deepEqual([first.caption, second.caption], ["Kapsyen contoh A", "Kapsyen contoh B"]);
  assert.equal(first.alt, undefined);
  assert.deepEqual(first.image, second.image);
  assert.notEqual(first.image.src, section.items[2].image.src);
  assert.equal(Object.keys(result.media).length, 2);
  assert.equal((await readdir(f.full(f.migration + "image-cache-v1"))).length, 2);

  const derivative = f.full(f.migration + "derivatives/" + first.image.src.split("/").at(-1));
  const originalDerivative = await readFile(derivative);
  await rm(derivative);
  await f.run("project-published-school.mjs");
  assert.equal(await f.read(f.archive), firstProjection);
  assert.equal(await f.read(f.reconciliation), firstReport);
  assert.deepEqual(await readFile(derivative), originalDerivative);
});

test("a missing mapped original or out-of-order slide prevents projection", async (t) => {
  const f = await createFixture(t);
  await rm(f.full(f.original));
  await assert.rejects(f.run("project-published-school.mjs"), { stderr: /ENOENT/u });
  await assert.rejects(f.read(f.archive), { code: "ENOENT" });
  f.newInventory.pages[1].sections[0].galleries[0].slides.reverse();
  await f.write(f.source + "inventory.json", json(f.newInventory));
  await assert.rejects(f.run("inspect-published-inventory.mjs", f.source + "inventory.json"),
    { stderr: /Slide position differs from source order/u });
});

test("incomplete review requires a separate output and preserves the default archive", async (t) => {
  const f = await createFixture(t);
  await f.run("project-published-school.mjs");
  const canonical = await readFile(f.full(f.archive));

  const mapping = f.source + "published-images.json";
  const images = JSON.parse(await f.read(mapping));
  await f.write(mapping, json(images.filter(({ assetRef }) => assetRef !== assetRefs[2])));

  await assert.rejects(f.run("project-published-school.mjs", "--allow-missing"),
    { stderr: /--allow-missing requires a separate --output-prefix/u });
  assert.deepEqual(await readFile(f.full(f.archive)), canonical);

  await f.run("project-published-school.mjs", "--allow-missing", "--output-prefix", "incomplete-review");
  const preview = JSON.parse(await f.read(f.migration + "incomplete-review/published-site.json"));
  const report = JSON.parse(await f.read(f.migration + "incomplete-review/reconciliation.json"));
  assert.equal(preview.pages[1].sections[0].items.find(({ id }) => id === inlineId).image, null);
  assert.deepEqual(report.missingImageReferences, [assetRefs[2]]);
  assert.deepEqual(report.missingImagePlacements, [inlineId]);
  assert.deepEqual(await readFile(f.full(f.archive)), canonical);
});

test("reviewed alternatives and passages remain bound to the reviewed derivative", async (t) => {
  const f = await createFixture(t);
  await f.run("project-published-school.mjs");
  await f.run("bind-image-alternatives.mjs");
  const artworkInputs = ["manifest.json", "public-review.json", "public-projection.json"].map((name) => f.artwork + name);
  await f.run("artwork/project-transcripts.mjs", ...artworkInputs);
  await f.run("bind-artwork-transcripts.mjs");
  const firstAlternatives = await f.read(f.alternatives);
  const firstBound = await f.read(f.bound);
  const projection = JSON.parse(await f.read(f.archive));
  const items = projection.pages[1].sections[0].items;
  const [first, second] = items[1].slides;
  const src = first.image.src;
  assert.deepEqual(JSON.parse(firstAlternatives).alternatives, {
    [sha(first.id) + ":" + src]: expectedAlt, [sha(second.id) + ":" + src]: expectedAlt,
  });
  assert.deepEqual(JSON.parse(firstBound).transcripts, [{
    placementKey: transcriptPlacementKey(first.id), partial: false, src,
    passages: [{ lang: "ms", role: "heading", text: passage.text }],
  }]);

  await f.run("bind-image-alternatives.mjs");
  await f.run("bind-artwork-transcripts.mjs");
  assert.equal(await f.read(f.alternatives), firstAlternatives);
  assert.equal(await f.read(f.bound), firstBound);

  first.image = items[2].image;
  await f.write(f.archive, json(projection));
  await assert.rejects(f.run("bind-image-alternatives.mjs"), { stderr: /Image was replaced/u });
  assert.equal(await f.read(f.alternatives), firstAlternatives);
  const rejected = JSON.parse((await f.run("bind-artwork-transcripts.mjs")).stdout);
  assert.deepEqual(rejected, { rendered: 0, reviewRequired: [transcriptPlacementKey(first.id)] });
  assert.deepEqual(JSON.parse(await f.read(f.bound)).transcripts, []);
});


test("upgrading V1 adds 384w while preserving full-size bindings and recoverable checksum identities", async (t) => {
  const f = await createFixture(t, { imageWidth: 2080 });
  const sharp = webRequire("sharp");
  const original = await readFile(f.full(f.original));
  const v1 = [];
  const relativeAsset = (name) => f.migration + "derivatives/" + name;
  const cache = f.migration + "image-cache-v1/" + sha(original) + ".json";

  // Seed a real V1 cache from the generated pixels and the V1 encoder settings.
  for (const width of [480, 960, 2048]) {
    const { data, info } = await sharp(original).autoOrient().resize({ width }).webp({ quality: 86 })
      .toBuffer({ resolveWithObject: true });
    const name = sha(data) + ".webp";
    await f.write(relativeAsset(name), data);
    const stats = await stat(f.full(relativeAsset(name)), { bigint: true });
    v1.push({ name, bytes: data.length, width, height: info.height, mtimeNs: stats.mtimeNs, ino: stats.ino });
  }
  const v1Records = v1.map(({ mtimeNs, ino, ...record }) => record);
  await f.write(cache, json(v1Records));

  await f.run("project-published-school.mjs");
  const upgraded = await f.read(f.archive);
  const reconciled = await f.read(f.reconciliation);
  const cacheBytes = await f.read(cache);
  const [added, ...reused] = JSON.parse(cacheBytes);
  assert.equal(added.width, 384);
  assert.deepEqual(reused, v1Records);
  assert.equal(sha(await readFile(f.full(relativeAsset(added.name)))) + ".webp", added.name);

  const { media, pages } = JSON.parse(upgraded);
  const items = pages[1].sections[0].items;
  const [first, second] = items[1].slides;
  assert.deepEqual(first.image, second.image);
  assert.deepEqual(first.image.variants.map(({ width }) => width), [384, 480, 960, 2048]);
  assert.equal(first.image.src, "/school-media/archive/" + v1.at(-1).name);
  assert.deepEqual(items[2].image.variants.map(({ width }) => width), [8]);
  for (const { name, bytes } of [added, ...v1Records]) assert.equal(media[name], bytes);

  await f.run("bind-image-alternatives.mjs");
  assert.equal(JSON.parse(await f.read(f.alternatives)).alternatives[sha(firstId) + ":" + first.image.src], expectedAlt);

  const smallFile = f.full(relativeAsset(added.name));
  const smallBefore = await stat(smallFile, { bigint: true });
  const cacheBefore = await stat(f.full(cache), { bigint: true });
  await f.run("project-published-school.mjs");
  assert.equal(await f.read(f.archive), upgraded);
  assert.equal(await f.read(f.reconciliation), reconciled);
  assert.equal((await stat(smallFile, { bigint: true })).mtimeNs, smallBefore.mtimeNs);
  assert.equal((await stat(f.full(cache), { bigint: true })).mtimeNs, cacheBefore.mtimeNs);

  // Simulate restoring the archive with the new derivative missing, then with bad bytes.
  for (const damage of [() => rm(smallFile), () => writeFile(smallFile, "corrupt synthetic variant")]) {
    await damage();
    await f.run("project-published-school.mjs");
    assert.equal(await f.read(f.archive), upgraded);
    assert.equal(await f.read(f.reconciliation), reconciled);
    assert.equal(await f.read(cache), cacheBytes);
    assert.equal(sha(await readFile(smallFile)) + ".webp", added.name);
    for (const { name, mtimeNs, ino } of v1) {
      const file = f.full(relativeAsset(name));
      assert.equal(sha(await readFile(file)) + ".webp", name);
      const stats = await stat(file, { bigint: true });
      assert.deepEqual([stats.mtimeNs, stats.ino], [mtimeNs, ino]);
    }
  }
});
