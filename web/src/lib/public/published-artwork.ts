import { archiveOnS3, readProjection } from "./archive-store";
import { cache } from "react";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import type { ArtworkTranscriptData } from "../../components/public/ArtworkTranscript";
import type { ArchivePage, ArchivePlacement } from "./published-archive";

type BoundTranscript = ArtworkTranscriptData & { placementKey: string; src: string };
export type ArtworkIndex = ReadonlyMap<string, BoundTranscript>;

function isPassage(value: unknown): value is ArtworkTranscriptData["passages"][number] {
  return typeof value === "object" && value !== null && "lang" in value
    && (value.lang === "ms" || value.lang === "ta" || value.lang === "ta-Latn")
    && "role" in value && (value.role === "heading" || value.role === "text")
    && "text" in value && typeof value.text === "string";
}

export const readPublishedArtwork = cache(async (): Promise<ArtworkIndex> => {
  const cwd = process.cwd();
  const schoolRoot = basename(cwd) === "web" ? resolve(cwd, "..") : cwd;
  const path = process.env.SCHOOL_PUBLISHED_ARTWORK_FILE ?? resolve(schoolRoot, ".school-local/artwork-intake/bound-public-projection.json");
  try {
    const data = JSON.parse(archiveOnS3() ? await readProjection("artwork") : await readFile(path, "utf8"));
    if (data.schemaVersion !== 1 || !Array.isArray(data.transcripts)) throw new Error("Invalid approved artwork projection.");
    const index = new Map<string, BoundTranscript>();
    for (const entry of data.transcripts) {
      const { placementKey, src, partial, passages } = entry;
      if (!/^artwork-[a-f0-9]{64}$/u.test(placementKey) || !/^\/school-media\/archive\/[a-f0-9]{64}\.webp$/u.test(src)
        || index.has(placementKey) || typeof partial !== "boolean" || !Array.isArray(passages) || !passages.every(isPassage)) {
        throw new Error("Invalid approved artwork placement.");
      }
      index.set(placementKey, {
        placementKey, src, partial,
        passages: passages.map(({ lang, role, text }) => ({ lang, role, text })),
      });
    }
    return index;
  } catch (error) {
    if (archiveOnS3() || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return new Map();
  }
});

export function artworkFor(artwork: ArtworkIndex, placement: ArchivePlacement): ArtworkTranscriptData | undefined {
  if (!placement.image || !artwork.size) return;
  const id = createHash("sha256").update("school-artwork-placement:v1\0" + placement.id).digest("hex");
  const entry = artwork.get("artwork-" + id);
  if (entry?.src !== placement.image.src) return;
  return { partial: entry.partial, passages: entry.passages };
}

export function searchableArtwork(artwork: ArtworkIndex, page: ArchivePage) {
  if (!artwork.size) return [];
  return page.sections.flatMap(({ items }) => items.flatMap((item) => {
    const placements = item.kind === "gallery" ? item.slides
      : item.kind === "inline" || item.kind === "background" ? [item] : [];
    return placements.flatMap((placement) => artworkFor(artwork, placement)?.passages.map(({ text }) => text) ?? []);
  }));
}
