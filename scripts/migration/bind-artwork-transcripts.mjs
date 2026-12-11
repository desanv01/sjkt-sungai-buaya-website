import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { projectArtworkTranscripts, transcriptPlacementKey } from "./artwork/project-transcripts.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = async (path) => JSON.parse((await readFile(resolve(root, path), "utf8")).replace(/^\uFEFF/u, ""));
const artwork = ".school-local/artwork-intake/";
const source = ".school-local/source/";
const [manifest, review, filtered, inventory, downloaded, samples, archive] = await Promise.all([
  read(artwork + "manifest.json"),
  read(artwork + "public-review.json"),
  read(artwork + "public-projection.json"),
  read(source + "inventory.json"),
  read(source + "published-images.json"),
  read(source + "published-sample.json"),
  read(".school-local/migration/published-site.json"),
]);

assert.deepEqual(filtered, projectArtworkTranscripts(manifest, review), "The filtered artwork projection differs from its approvals.");
const approvedByKey = new Map();
for (const approval of review.records) {
  for (const id of approval.placements) approvedByKey.set(transcriptPlacementKey(id), approval.sha256);
}
const fetchedByReference = new Map([...downloaded, ...samples].filter(({ assetRef }) => assetRef)
  .map(({ assetRef, sha256 }) => [assetRef, sha256]));
const sourceImageHashes = new Map();
for (const { sections } of inventory.pages) {
  for (const { placements, galleries } of sections) {
    for (const { sourceId, assetRef } of [...placements, ...galleries.flatMap(({ slides }) => slides)]) {
      sourceImageHashes.set(transcriptPlacementKey(sourceId), fetchedByReference.get(assetRef));
    }
  }
}

const derivativeByPlacement = new Map();
for (const { sections } of archive.pages) {
  for (const { items } of sections) {
    for (const item of items.flatMap((item) => item.kind === "gallery" ? item.slides : [item])) {
      if (!item.image) continue;
      const name = /^\/school-media\/archive\/([a-f0-9]{64}\.webp)$/u.exec(item.image.src)?.[1];
      assert.ok(name && Object.hasOwn(archive.media, name), "A placement references a derivative outside the approved gallery.");
      derivativeByPlacement.set(transcriptPlacementKey(item.id), item.image.src);
    }
  }
}

const transcripts = [];
const derivativesByOriginal = new Map();
const reviewRequired = [];
for (const transcript of filtered.transcripts) {
  const { placementKey } = transcript;
  const src = derivativeByPlacement.get(placementKey);
  const original = approvedByKey.get(placementKey);
  if (!src || sourceImageHashes.get(placementKey) !== original) {
    reviewRequired.push(placementKey);
    continue;
  }
  if (!derivativesByOriginal.has(original)) {
    let names = [];
    try {
      const records = await read(".school-local/migration/image-cache-v1/" + original + ".json");
      names = records.map(({ name }) => "/school-media/archive/" + name);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    derivativesByOriginal.set(original, new Set(names));
  }
  if (!derivativesByOriginal.get(original).has(src)) {
    reviewRequired.push(placementKey);
    continue;
  }
  transcripts.push({ ...transcript, src });
}

const output = resolve(root, artwork + "bound-public-projection.json");
const temporary = output + "." + randomUUID() + ".pending";
try {
  await writeFile(temporary, JSON.stringify({ schemaVersion: 1, transcripts }, null, 2) + "\n", { flag: "wx" });
  await rename(temporary, output);
} finally {
  await rm(temporary, { force: true });
}
console.log(JSON.stringify({ rendered: transcripts.length, reviewRequired }, null, 2));
