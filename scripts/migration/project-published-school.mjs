import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { inspectPublishedInventory } from "./inspect-published-inventory.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const source = resolve(root, ".school-local/source");
const migrationDirectory = resolve(root, ".school-local/migration");
const publicPath = "/school-media/archive/";
const webRequire = createRequire(new URL("../../web/package.json", import.meta.url));
const readJson = async (path) => JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/u, ""));
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function sourceFile(path) {
  const resolved = await realpath(resolve(source, path));
  const inside = relative(await realpath(source), resolved);
  assert.ok(inside && inside !== ".." && !inside.startsWith(".." + sep) && !isAbsolute(inside),
    "Source inputs must be inside the school source directory.");
  return resolved;
}

async function atomicWrite(path, data) {
  const temp = path + "." + randomUUID() + ".pending";
  await mkdir(dirname(path), { recursive: true });
  try {
    await writeFile(temp, data, { flag: "wx" });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

function bodyLanguage(block) {
  return /^(ta|ms|en)(?:-|$)/i.exec(block.declaredLang ?? "")?.[1].toLowerCase()
    ?? (block.scripts?.includes("Taml") && !block.scripts.includes("Latn") ? "ta" : "ms");
}

function projectLink(link, routes) {
  const target = new URL(link.href);
  if (link.sameSiteRoute && routes.has(link.sameSiteRoute)) {
    return routes.get(link.sameSiteRoute) + target.hash;
  }
  if (["https:", "http:", "mailto:", "tel:"].includes(target.protocol)) return link.href;
}

function dateFrom(text) {
  const monthNames = ["JANUARI", "FEBRUARI", "MAC", "APRIL", "MEI", "JUN", "JULAI", "OGOS",
    "SEPTEMBER", "OKTOBER", "NOVEMBER", "DISEMBER"];
  const named = text.toUpperCase().match(new RegExp("\\b(\\d{1,2})[\\s.]+(" + monthNames.join("|") + ")[\\s.]+(20\\d{2})\\b", "u"));
  const numeric = text.match(/\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b/u);
  if (!named && !numeric) return;
  const [, day, month, year] = named ?? numeric;
  const monthNumber = named ? monthNames.indexOf(month) + 1 : Number(month);
  const iso = [year, String(monthNumber).padStart(2, "0"), day.padStart(2, "0")].join("-");
  const date = new Date(iso);
  if (Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso)) return iso;
}

function publicPlacement(placement, images, kind = placement.kind) {
  return {
    id: placement.sourceId, kind, position: placement.position,
    image: images.get(placement.assetRef) ?? null,
    alt: placement.alt && placement.alt !== "Carousel image" ? placement.alt : undefined,
    caption: placement.caption || undefined,
  };
}

function migrationPlacements(section) {
  const videoOrders = new Set(section.placements.filter(({ kind }) => kind === "video").map(({ domPosition }) => domPosition));
  const thumbnailOrders = new Set(section.placements.filter(({ videoThumbnail }) => videoThumbnail).map(({ domPosition }) => domPosition));
  return section.placements.filter(({ kind, videoThumbnail, domPosition }) => {
    if (kind === "video" || videoThumbnail) return false;
    // The source places a generated card background six nodes after the video and three before its thumbnail.
    return kind !== "background" || !videoOrders.has(domPosition - 6) || !thumbnailOrders.has(domPosition + 3);
  });
}

function projectPage(page, routes, images, greeting) {
  const title = page.navigation.find(({ route }) => route === page.publishedRoute)?.label ?? page.publishedRoute;
  const sections = page.sections.map((section) => {
    const items = [];
    const append = (item, node) => items.push({ ...item, order: node.domPosition });
    for (const text of section.text) append({
      id: section.sourceId + ":text:" + text.domPosition, kind: "text", tag: text.tag,
      lang: bodyLanguage(text), text: text.text,
    }, text);
    for (const placement of migrationPlacements(section)) append(publicPlacement(placement, images), placement);
    for (const gallery of section.galleries) append({
      id: gallery.sourceId, kind: "gallery", slides: gallery.slides.map((slide) => publicPlacement(slide, images)),
    }, gallery);
    for (const widget of section.widgets) {
      assert.ok(["marquee", "countdown"].includes(widget.kind), "Unexpected published widget requires review.");
      const deadline = widget.kind === "countdown" ? widget.settings["data-date"] : undefined;
      const at = deadline && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/u.test(deadline)
        ? deadline.replace(" ", "T") + ":00+08:00" : undefined;
      append({
        id: widget.sourceId, kind: widget.kind,
        text: widget.kind === "marquee" ? greeting ?? widget.text : widget.text,
        at, sourceTime: deadline,
      }, widget);
    }
    const anchors = [];
    for (const link of section.links) {
      const href = projectLink(link, routes);
      if (!href) continue;
      if (!link.text && link.sameSiteRoute === page.publishedRoute && new URL(link.href).hash) {
        anchors.push({ id: link.sourceId, anchor: new URL(link.href).hash.slice(1), href });
        continue;
      }
      append({ id: link.sourceId, kind: "link", href, text: link.text || href }, link);
    }
    return { id: section.sourceId, position: section.position, anchors, items: items.sort((a, b) => a.order - b.order) };
  });
  const textual = sections.flatMap(({ items }) => items.filter(({ kind }) => kind === "text"));
  const headline = page.proposedTarget === "/" ? undefined : textual.find(({ tag }) => /^h[1-6]$/u.test(tag));
  const date = dateFrom(textual.filter(({ tag }) => tag === "p").map(({ text }) => text).join("\n"));
  return {
    id: page.sourceId, pathname: page.proposedTarget, title: headline?.text ?? title,
    headlineId: headline?.id,
    parentPathname: page.parentId ? routes.get(page.parentId.replace(/^page:/u, "")) : null,
    date, sections,
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      "allow-missing": { type: "boolean" },
      "intake-prefix": { type: "string" },
      "output-prefix": { type: "string" },
    },
  });
  const intakePrefix = values["intake-prefix"];
  const outputPrefix = values["output-prefix"];
  for (const prefix of [intakePrefix, outputPrefix]) {
    assert.ok(prefix === undefined || /^[a-z0-9][a-z0-9_-]{0,63}$/iu.test(prefix),
      "Intake and output prefixes must be valid local directory names.");
  }
  assert.ok(!intakePrefix || outputPrefix, "An alternate intake needs a separate output prefix.");
  assert.ok(!values["allow-missing"] || outputPrefix, "--allow-missing requires a separate --output-prefix.");
  const inputPath = (filename) => intakePrefix ? intakePrefix + "/" + filename : filename;
  const output = outputPrefix ? resolve(migrationDirectory, outputPrefix) : migrationDirectory;
  await mkdir(output, { recursive: true });
  const realOutput = await realpath(output);
  const realMigration = await realpath(migrationDirectory);
  assert.ok(outputPrefix ? realOutput.startsWith(realMigration + sep) : realOutput === realMigration,
    "A prefixed projection must use a separate subdirectory of the school migration directory.");
  const raw = await readFile(await sourceFile(inputPath("inventory.json")));
  const inventory = JSON.parse(raw.toString("utf8"));
  const inspected = inspectPublishedInventory(inventory);
  const legacy = await readJson(resolve(root, "web/src/domain/legacy-routes.json"));
  assert.deepEqual(new Set(inventory.pages.map((page) => page.publishedRoute)), new Set(legacy.map((route) => route.sourcePath)),
    "Published routes differ from the canonical route map.");
  const routes = new Map(legacy.map(({ sourcePath, pathname }) => [sourcePath, pathname]));
  for (const page of inventory.pages) {
    assert.equal(page.visibility, "published");
    assert.equal(page.snapshot.scope, "published-anonymous");
    assert.equal(page.proposedTarget, routes.get(page.publishedRoute));
  }

  const samples = await readJson(await sourceFile(inputPath("published-sample.json")));
  let fetched = [];
  try {
    fetched = await readJson(await sourceFile(inputPath("published-images.json")));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const entries = new Map();
  for (const row of [...fetched, ...samples]) {
    const sample = samples.includes(row);
    assert.equal(row.scope, sample ? "round-2-published-copy" : "published-anonymous");
    if (row.assetRef) entries.set(row.assetRef, row);
  }
  const greetingEntry = samples.find(({ assetRef }) => assetRef === null);
  const approvedGreeting = await readFile(await sourceFile(greetingEntry.file));
  assert.equal(digest(approvedGreeting), greetingEntry.sha256);
  const variants = Object.create(null);
  const images = new Map();
  const cachedByChecksum = new Map();
  const stem = resolve(output, "derivatives");
  const sharp = webRequire("sharp");
  const derivativeCache = resolve(output, "image-cache-v1");
  const imageIds = new Set();
  for (const page of inventory.pages) for (const section of page.sections) {
    for (const placement of migrationPlacements(section)) {
      if (placement.assetRef) imageIds.add(placement.assetRef);
    }
    for (const gallery of section.galleries) for (const { assetRef } of gallery.slides) if (assetRef) imageIds.add(assetRef);
  }
  for (const assetRef of [...entries.keys()]) {
    assert.ok(inventory.assetReferences.some(({ sourceId }) => sourceId === assetRef), "Image mapping has an unknown asset reference.");
  }
  const missing = [...imageIds].filter((id) => !entries.has(id));
  if (missing.length && !values["allow-missing"]) throw new Error("Published image mapping is missing " + missing.length + " image references. Use --allow-missing with --output-prefix for an incomplete local review.");

  async function reuseDerivatives(path) {
    let records;
    try {
      records = await readJson(path);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      return [];
    }

    const verified = [];
    for (const record of records) {
      const { name, bytes } = record;
      if (!/^[a-f0-9]{64}\.webp$/u.test(name)) continue;
      try {
        const saved = await readFile(resolve(stem, name));
        if (saved.length === bytes && digest(saved) + ".webp" === name) verified.push(record);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    return verified;
  }

  async function encode(original, cachePath, cached) {
    const sharpImage = sharp(original, { limitInputPixels: 67_108_864 });
    const metadata = await sharpImage.metadata();
    assert.ok(["jpeg", "png", "webp", "gif", "heif", "avif"].includes(metadata.format), "Expected a supported raster image.");
    const oriented = metadata.autoOrient ?? metadata;
    const widths = [...new Set([384, 480, 960, 2048].map((width) => Math.min(oriented.width, width)))];
    if (cached.length === widths.length && widths.every((width, index) => cached[index].width === width)) {
      return cached;
    }

    const existing = new Map(cached.map((record) => [record.width, record]));
    const records = [];
    for (const width of widths) {
      const record = existing.get(width);
      if (record) {
        records.push(record);
        continue;
      }
      const image = await sharpImage.clone().autoOrient().resize({ width }).webp({ quality: 86 }).toBuffer({ resolveWithObject: true });
      const name = digest(image.data) + ".webp";
      const file = resolve(stem, name);
      await atomicWrite(file, image.data);
      records.push({ name, bytes: image.data.length, width: image.info.width, height: image.info.height });
    }
    await atomicWrite(cachePath, JSON.stringify(records));
    return records;
  }

  async function generate(original, checksum) {
    const cachePath = resolve(derivativeCache, checksum + ".json");
    const cached = await reuseDerivatives(cachePath);
    const records = await encode(original, cachePath, cached);
    const encodings = records.map(({ name, bytes, width, height }) => {
      variants[name] = bytes;
      return { src: publicPath + name, width, height };
    });
    return { ...encodings.at(-1), variants: encodings };
  }

  const work = [...imageIds].filter((id) => entries.has(id));
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let index = next++; index < work.length; index = next++) {
      const id = work[index];
      const row = entries.get(id);
      const original = await readFile(await sourceFile(row.file));
      const checksum = digest(original);
      assert.equal(original.length, row.bytes);
      assert.equal(checksum, row.sha256);
      if (!cachedByChecksum.has(checksum)) cachedByChecksum.set(checksum, generate(original, checksum));
      images.set(id, await cachedByChecksum.get(checksum));
    }
  }));

  const pages = inventory.pages.map((page) => projectPage(page, routes, images, approvedGreeting.toString("utf8").trimEnd()));
  const projectedSections = pages.flatMap(({ sections }) => sections);
  const projectedItems = projectedSections.flatMap(({ items }) => items);
  const projectedGalleries = projectedItems.filter(({ kind }) => kind === "gallery");
  const projectedSlides = projectedGalleries.flatMap(({ slides }) => slides);
  const projectedImages = [...projectedSlides, ...projectedItems.filter(({ kind }) => kind === "inline" || kind === "background")];
  const missingPlacements = projectedImages.filter(({ image }) => !image).map(({ id }) => id);
  if (missingPlacements.length && !values["allow-missing"]) {
    throw new Error("The published projection has " + missingPlacements.length + " unresolved image placements.");
  }
  assert.equal(projectedSections.length, inventory.counts.sections);
  assert.equal(projectedGalleries.length, inventory.counts.galleries);
  assert.equal(projectedSlides.length, inventory.counts.slides);
  assert.equal(projectedItems.filter(({ kind }) => kind === "marquee" || kind === "countdown").length, inventory.counts.widgets);
  const projectedLinks = projectedItems.filter(({ kind }) => kind === "link").length
    + projectedSections.reduce((count, { anchors }) => count + anchors.length, 0);
  assert.equal(projectedLinks, inventory.counts.links);
  const report = {
    ...inspected, inventorySha256: digest(raw), sourceImageReferences: imageIds.size, verifiedImageReferences: images.size,
    missingImageReferences: missing,
    resolvedImagePlacements: projectedImages.length - missingPlacements.length,
    missingImagePlacements: missingPlacements,
    projectedLinks,
    deferredVideoIds: inventory.pages.flatMap((page) => page.sections.flatMap(({ placements }) =>
      placements.filter(({ kind }) => kind === "video").map(({ sourceId }) => sourceId))),
    excludedVideoMedia: inventory.pages.flatMap((page) => page.sections.flatMap((section) => {
      const published = new Set(migrationPlacements(section).map(({ sourceId }) => sourceId));
      return section.placements.filter(({ kind, sourceId }) => kind !== "video" && !published.has(sourceId))
        .map(({ sourceId }) => sourceId);
    })),
  };
  const projection = {
    version: 1, pages, media: Object.fromEntries(Object.entries(variants).sort(([a], [b]) => a.localeCompare(b))),
  };
  const outputJson = JSON.stringify(projection, null, 2) + "\n";
  await atomicWrite(resolve(output, "published-site.json"), outputJson);
  await atomicWrite(resolve(output, "reconciliation.json"), JSON.stringify({ ...report, projectionSha256: digest(outputJson) }, null, 2) + "\n");
  console.log(JSON.stringify({
    ...report, missingImageReferences: missing.length, missingImagePlacements: missingPlacements.length,
  }, null, 2));
}

await main();
