import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const local = resolve(root, ".school-local");
const parse = async (path) => JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/u, ""));
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

const catalog = await parse(resolve(local, "artwork-intake/review-catalog.json"));
const archive = await parse(resolve(local, "migration/published-site.json"));
const sourceRoot = await realpath(resolve(local, "source"));
const sourceRows = await parse(resolve(sourceRoot, "published-images.json"));
const sourceByHash = new Map(sourceRows.map((row) => [row.sha256, row]));
const photos = new Map();
for (const page of archive.pages) {
  for (const section of page.sections) {
    for (const item of section.items) {
      const placements = item.kind === "gallery" ? item.slides : [item];
      for (const placement of placements) {
        if (placement.image) photos.set(placement.id, placement.image);
      }
    }
  }
}

const reviews = new Map();
for (const part of ["a", "b", "c"]) {
  const data = await parse(resolve(local, "alt-review", part + ".json"));
  for (const row of data) {
    assert.ok(/^[a-f0-9]{64}$/u.test(row.sha256) && sourceByHash.has(row.sha256) && !reviews.has(row.sha256),
      "Invalid, unknown or duplicate reviewed image.");
    assert.ok(["photo", "artwork", "decorative"].includes(row.kind), "Invalid image purpose.");
    assert.ok(["verified", "needs-school-review"].includes(row.review), "Invalid review status.");
    reviews.set(row.sha256, row);
  }
}
assert.equal(reviews.size, sourceByHash.size, "Every published original needs a review disposition.");

const alternatives = Object.create(null);
let placements = 0;
for (const image of catalog.images) {
  const review = reviews.get(image.sha256);
  assert.ok(review, "Missing original review.");
  if (review.review !== "verified" || review.kind === "decorative") continue;
  const alt = review.altMs?.trim();
  assert.ok(typeof alt === "string" && alt.length > 0 && alt.length <= 420, "Invalid alternative text.");
  assert.ok(!/[<>\u0000-\u001F]|https?:\/\/|[\w.-]+@[\w.-]+\.[\w-]+/iu.test(alt), "Private or markup text requires review.");
  const source = sourceByHash.get(image.sha256);
  const original = await realpath(resolve(sourceRoot, source.file));
  const inside = relative(sourceRoot, original);
  assert.ok(inside && inside !== ".." && !inside.startsWith(".." + sep) && !isAbsolute(inside),
    "Reviewed original must be inside the school source directory.");
  const bytes = await readFile(original);
  assert.equal(sha(bytes), image.sha256, "Original differs from the reviewed pixels.");
  const cached = await parse(resolve(local, "migration/image-cache-v1", image.sha256 + ".json"));
  const authorizedNames = new Set(cached.map((item) => item.name));
  for (const placement of image.placements) {
    const published = photos.get(placement.sourceId);
    assert.ok(published, "Reviewed placement is missing from the published archive.");
    const match = /^\/school-media\/archive\/([a-f0-9]{64}\.webp)$/u.exec(published.src);
    assert.ok(match && authorizedNames.has(match[1]), "Image was replaced after its alternative was reviewed.");
    assert.ok(Object.hasOwn(archive.media, match[1]), "Unpublished image in alternatives.");
    const key = sha(placement.sourceId) + ":" + published.src;
    assert.ok(!Object.hasOwn(alternatives, key), "Duplicate reviewed placement.");
    alternatives[key] = alt;
    placements++;
  }
}

const target = resolve(local, "migration/image-alternatives.json");
const temporary = target + "." + randomUUID() + ".pending";
const output = { version: 1, alternatives: Object.fromEntries(Object.entries(alternatives).sort(([a], [b]) => a.localeCompare(b))) };
try {
  await writeFile(temporary, JSON.stringify(output) + "\n", { flag: "wx" });
  await rename(temporary, target);
} finally {
  await rm(temporary, { force: true });
}
console.log("Published " + Object.keys(alternatives).length + " Malay image descriptions covering " + placements + " placements.");
