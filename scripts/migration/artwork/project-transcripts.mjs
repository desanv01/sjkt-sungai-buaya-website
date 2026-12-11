import { createHash } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const digestPattern = /^[a-f0-9]{64}$/u;
const headings = new Set([
  "heading", "event-title", "screen-caption", "crest-title", "sign-heading", "backdrop-heading",
  "embedded-poster-heading", "wall-poster-heading", "worksheet-heading",
]);
const textRoles = new Set([
  "body", "subtitle", "greeting", "motto", "crest-motto", "diagram-label", "callout",
  "slogan", "proverb", "wall-poster-body", "numbered-text", "footer", "checkbox-label",
  "list-item", "field-label", "field-value", "blank-field-label", "illustration-label",
]);
const contactOrLocator = /https?:|www\.|@|[<>]|(?:\b(?:url|file|mailto|gdrive|asset-ref|sourceId)\s*:)|\b[\w-]+(?:\.[\w-]+)*\.(?:my|edu|gov|com|org|net)\b|(?:^|\s)[A-Z]:[\\/]|(?:^|[\s(])\\\\|(?:^|\s)(?:\+?\d[\d ()-]{6,}\d)(?=\s|$|[.,;])|\b\d{6,}\b|\b(?:email|e-mel|tel(?:efon)?|whatsapp|pairing code|access code|kata laluan)\b/iu;

export function sha256(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function transcriptPlacementKey(sourceId) {
  if (typeof sourceId !== "string" || !sourceId.length) {
    throw new Error("Missing source placement key.");
  }
  return "artwork-" + sha256("school-artwork-placement:v1\0" + sourceId);
}

export function transcriptPassageDigest({ order, lang, role, text }) {
  return sha256(JSON.stringify([order, lang, role, text]));
}

export function isApprovedArtworkText(text) {
  return typeof text === "string" && Boolean(text.trim()) && !contactOrLocator.test(text);
}

function publicPassage(segment) {
  const { lang, role, text } = segment;
  const heading = headings.has(role);
  if ((!heading && !textRoles.has(role)) || !["ms", "ta", "ta-Latn"].includes(lang)
      || !isApprovedArtworkText(text)) {
    throw new Error("An approved artwork passage failed the public text checks.");
  }
  return { lang, role: heading ? "heading" : "text", text };
}

export function projectArtworkTranscripts(manifest, review) {
  if (manifest?.schemaVersion !== 1 || review?.schemaVersion !== 1
      || !Array.isArray(manifest.records) || !Array.isArray(review.records)) {
    throw new Error("Unsupported artwork manifest or review schema.");
  }

  const records = new Map();
  for (const record of manifest.records) {
    if (!digestPattern.test(record.sha256) || records.has(record.sha256)) {
      throw new Error("Invalid or repeated artwork image checksum.");
    }
    records.set(record.sha256, record);
  }

  const transcripts = [];
  const reviewedImages = new Set();
  const projectedPlacements = new Set();
  for (const approval of review.records) {
    const record = records.get(approval.sha256);
    if (!record || reviewedImages.has(approval.sha256)
        || record.inspection !== "source-pixels"
        || record.editorialStatus !== "school-review"
        || record.context !== "school-source"
        || !["partial", "complete-readable-content"].includes(record.transcriptionState)
        || !Array.isArray(record.segments) || !Array.isArray(record.placements)) {
      throw new Error("Artwork approval references an unreviewed, held, or repeated image.");
    }
    reviewedImages.add(approval.sha256);

    if (!Array.isArray(approval.passages) || !approval.passages.length
        || !Array.isArray(approval.placements) || !approval.placements.length) {
      throw new Error("Artwork approval requires verified passages and placements.");
    }

    const sourcePlacements = new Set(record.placements.map(({ sourceId }) => sourceId));
    const sourcePassages = new Map(record.segments.map((segment) => [segment.order, segment]));
    if (sourcePassages.size !== record.segments.length) {
      throw new Error("Artwork source contains repeated passage order.");
    }
    let previousOrder = 0;
    const passages = approval.passages.map(({ order, digest }) => {
      const segment = sourcePassages.get(order);
      if (!Number.isSafeInteger(order) || order <= previousOrder || !segment
          || !digestPattern.test(digest) || transcriptPassageDigest(segment) !== digest) {
        throw new Error("Artwork passage approval is stale or out of reading order.");
      }
      previousOrder = order;
      return publicPassage(segment);
    });

    for (const sourceId of approval.placements) {
      if (!sourcePlacements.has(sourceId) || projectedPlacements.has(sourceId)) {
        throw new Error("Artwork approval references an unknown or repeated placement.");
      }
      projectedPlacements.add(sourceId);
      transcripts.push({
        placementKey: transcriptPlacementKey(sourceId),
        partial: record.transcriptionState === "partial" || passages.length !== record.segments.length,
        passages,
      });
    }
  }
  transcripts.sort((a, b) => a.placementKey.localeCompare(b.placementKey, "en"));
  return { schemaVersion: 1, transcripts };
}

async function readJson(path) {
  return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/u, ""));
}

async function main([manifestPath, reviewPath, outputPath, ...unexpected]) {
  if (!manifestPath || !reviewPath || !outputPath || unexpected.length) {
    throw new Error("Usage: node scripts/migration/artwork/project-transcripts.mjs <manifest.json> <review.json> <output.json>");
  }
  if ([manifestPath, reviewPath].some((path) => resolve(path) === resolve(outputPath))) {
    throw new Error("Use a separate file for the public projection.");
  }
  const [manifest, review] = await Promise.all([readJson(manifestPath), readJson(reviewPath)]);
  const projection = projectArtworkTranscripts(manifest, review);
  const pending = outputPath + "." + process.pid + ".pending";
  try {
    await writeFile(pending, JSON.stringify(projection, null, 2) + "\n", { flag: "wx" });
    await rename(pending, outputPath);
  } finally {
    await rm(pending, { force: true });
  }
  console.log("Projected " + projection.transcripts.length + " artwork placements.");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main(process.argv.slice(2));
}
