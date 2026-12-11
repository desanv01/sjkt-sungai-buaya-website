import { cache } from "react";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";

export function imageAlternativeKey(placementId: string, src: string): string {
  return createHash("sha256").update(placementId).digest("hex") + ":" + src;
}

export const readImageAlternatives = cache(async (): Promise<ReadonlyMap<string, string>> => {
  const cwd = process.cwd();
  const schoolRoot = basename(cwd) === "web" ? resolve(cwd, "..") : cwd;
  const directory = process.env.SCHOOL_PUBLISHED_ARCHIVE_DIR ?? resolve(schoolRoot, ".school-local/migration");
  let bytes: string;
  try {
    bytes = await readFile(resolve(directory, "image-alternatives.json"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Map();
    throw error;
  }

  const document = JSON.parse(bytes);
  if (document?.version !== 1 || !document.alternatives || typeof document.alternatives !== "object" || Array.isArray(document.alternatives)) {
    throw new Error("Invalid published image alternatives.");
  }
  const result = new Map<string, string>();
  for (const [key, alt] of Object.entries(document.alternatives)) {
    if (!/^[a-f0-9]{64}:\/school-media\/archive\/[a-f0-9]{64}\.webp$/u.test(key) ||
        typeof alt !== "string" || !alt.trim() || alt.length > 420) {
      throw new Error("Invalid published image description.");
    }
    result.set(key, alt);
  }
  return result;
});
