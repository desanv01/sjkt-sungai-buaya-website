import { archiveOnS3, readProjection, readDerivative } from "./archive-store";
import { cache } from "react";
import { createHash } from "node:crypto";
import { open, readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";

type ArchiveVariant = { src: string; width: number; height: number };
export type ArchiveImage = ArchiveVariant & { variants: ArchiveVariant[] };
type ArchiveItemBase = { id: string; order: number };
export type ArchiveText = ArchiveItemBase & { kind: "text"; text: string; lang: string; tag: string };
export type ArchivePlacement = {
  id: string;
  position: number;
  image: ArchiveImage | null;
  alt?: string;
  caption?: string;
  crop?: { x: number; y: number };
};
export type ArchiveGallery = ArchiveItemBase & { kind: "gallery"; slides: ArchivePlacement[] };
export type ArchiveWidget = ArchiveItemBase & { kind: "marquee" | "countdown"; text: string; at?: string; sourceTime?: string };
export type ArchiveItem = ArchiveText | (ArchiveItemBase & ArchivePlacement & { kind: "inline" | "background" })
  | ArchiveGallery | ArchiveWidget | (ArchiveItemBase & { kind: "link"; href: string; text: string });
export type ArchiveSection = {
  id: string;
  position: number;
  anchors: { id: string; anchor: string; href: string }[];
  items: ArchiveItem[];
};
export type ArchivePage = {
  id: string;
  pathname: string;
  title: string;
  parentPathname: string | null;
  headlineId?: string;
  date?: string;
  sections: ArchiveSection[];
};

export type PublishedArchiveProjection = { version: 1; pages: ArchivePage[]; media: Record<string, number> };

export function archiveDirectory() {
  const cwd = process.cwd();
  const schoolRoot = basename(cwd) === "web" ? resolve(cwd, "..") : cwd;
  return process.env.SCHOOL_PUBLISHED_ARCHIVE_DIR ?? resolve(schoolRoot, ".school-local/migration");
}

function parseProjection(json: string) {
  const data = JSON.parse(json) as PublishedArchiveProjection;
  if (data.version !== 1 || !Array.isArray(data.pages) || typeof data.media !== "object" || data.media === null) {
    throw new Error("Invalid published school archive projection.");
  }
  return data;
}

let cachedRevision: { key: string; contents: Promise<PublishedArchiveProjection> } | undefined;

export const readPublishedArchive = cache(async (): Promise<PublishedArchiveProjection | null> => {
  if (archiveOnS3()) {
    const json = await readProjection("archive");
    if (cachedRevision?.key !== json) cachedRevision = { key: json, contents: Promise.resolve(parseProjection(json)) };
    return cachedRevision.contents;
  }
  const path = resolve(archiveDirectory(), "published-site.json");
  let file;
  try {
    file = await open(path);
  } catch (error) {
    if (archiveOnS3() || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return null;
  }

  try {
    // Read and fingerprint the same file handle. A replaced projection becomes a new revision,
    // while a request that already opened the previous revision can finish against its allowlist.
    const stats = await file.stat({ bigint: true });
    const key = [path, stats.dev, stats.ino, stats.size, stats.mtimeNs].join(":");
    if (cachedRevision?.key !== key) {
      const contents = file.readFile("utf8").then(parseProjection);
      cachedRevision = { key, contents };
    }
    try {
      return await cachedRevision.contents;
    } catch (error) {
      if (cachedRevision?.key === key) cachedRevision = undefined;
      throw error;
    }
  } finally {
    await file.close();
  }
});

export async function readPublishedArchiveImage(name: string, length?: number) {
  if (!/^[a-f0-9]{64}\.webp$/u.test(name)) return null;
  try {
    const bytes = archiveOnS3() ? await readDerivative(name, length) : await readFile(resolve(archiveDirectory(), "derivatives", name));
    if (length !== undefined && bytes.length !== length) throw new Error("Published school image has the wrong length.");
    if (createHash("sha256").update(bytes).digest("hex") + ".webp" !== name) {
      throw new Error("Published school image has the wrong checksum.");
    }
    return bytes;
  } catch (error) {
    if (archiveOnS3() || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return null;
  }
}
