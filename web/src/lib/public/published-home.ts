import "server-only";

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { archiveOnS3, readProjection } from "./archive-store";
import { cache } from "react";
import type { Localized, PublicHomeData, PublicImage, PublicNavigationItem } from "../../domain/public";
import { publicSample, schoolMotto } from "./content";
import { archiveDirectory } from "./published-archive";

type PublishedHome = { home: PublicHomeData; motto: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLocalized(value: unknown): value is Localized {
  return isRecord(value) && typeof value.ms === "string"
    && (value.ta === undefined || typeof value.ta === "string");
}

function isInternalHref(value: unknown): value is string {
  return typeof value === "string" && /^\/(?!\/)[^\\\s]*$/u.test(value);
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(value) && Number.isFinite(Date.parse(value));
}

function isImage(value: unknown): value is PublicImage {
  return isRecord(value) && typeof value.src === "string"
    && /^\/school-media\/(?:archive\/[a-f0-9]{64}\.webp|[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp))$/iu.test(value.src)
    && typeof value.alt === "string"
    && typeof value.width === "number" && Number.isSafeInteger(value.width) && value.width > 0
    && typeof value.height === "number" && Number.isSafeInteger(value.height) && value.height > 0
    && (value.caption === undefined || isLocalized(value.caption));
}

function isNavigation(value: unknown): value is PublicNavigationItem {
  return isRecord(value) && typeof value.id === "string" && isLocalized(value.label)
    && (value.href === undefined || isInternalHref(value.href))
    && Array.isArray(value.children) && value.children.every(isNavigation);
}

function isHome(value: unknown): value is PublicHomeData {
  if (!isRecord(value) || !isRecord(value.activity)) return false;
  const { activity } = value;
  return (value.locale === "ms" || value.locale === "ta")
    && isLocalized(value.schoolName) && isImage(value.banner)
    && isLocalized(value.greeting) && isLocalized(value.seasonalGreeting)
    && Array.isArray(value.notices) && value.notices.every((item: unknown) =>
      isRecord(item) && typeof item.id === "string" && isLocalized(item.title)
      && Number.isSafeInteger(item.year) && (item.date === undefined || isDate(item.date))
      && (item.href === undefined || isInternalHref(item.href)))
    && Array.isArray(value.shortcuts) && value.shortcuts.every((item: unknown) =>
      isRecord(item) && isLocalized(item.label) && isInternalHref(item.href))
    && Array.isArray(value.navigation) && value.navigation.every(isNavigation)
    && isLocalized(activity.title) && isLocalized(activity.description)
    && isInternalHref(activity.href) && isDate(activity.date)
    && Array.isArray(activity.photos) && activity.photos.every(isImage);
}

export const readPublishedHome = cache(async (): Promise<PublishedHome> => {
  const path = resolve(archiveDirectory(), "published-home.json");
  let source: string;
  try {
    source = archiveOnS3() ? await readProjection("home") : await readFile(path, "utf8");
  } catch (error) {
    if (archiveOnS3() || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return { home: publicSample, motto: schoolMotto };
  }

  const projection: unknown = JSON.parse(source);
  if (!isRecord(projection) || projection.version !== 1
    || typeof projection.motto !== "string" || !isHome(projection.home)) {
    throw new Error("Invalid published school homepage projection.");
  }
  return { home: projection.home, motto: projection.motto };
});
