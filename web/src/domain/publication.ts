import type {
  ContentRecord,
  ContentRelease,
  ContentRevision,
  MediaAsset,
  MediaPlacement,
} from "./content";

export type StaffScope = {
  role: "contributor" | "publisher" | "owner";
  assignedRecordIds: ReadonlySet<string>;
  mayCreateDrafts: boolean;
};

export type EditorialAction =
  | "create-draft"
  | "upload-private"
  | "edit-draft"
  | "preview-draft"
  | "request-review"
  | "publish"
  | "schedule"
  | "unpublish"
  | "restore"
  | "manage-site";

export type EditorialTarget = { kind: "content" | "navigation"; id: string };

export function canPerformEditorialAction(
  staff: StaffScope | null,
  action: EditorialAction,
  target?: EditorialTarget,
): boolean {
  if (!staff) return false;
  const owner = staff.role === "owner";
  const assigned = target?.kind === "content" && staff.assignedRecordIds.has(target.id);

  switch (action) {
    case "create-draft":
      return target?.kind === "navigation" ? owner : owner || staff.mayCreateDrafts;
    case "upload-private":
      return owner || (target ? assigned : staff.assignedRecordIds.size > 0);
    case "edit-draft":
    case "preview-draft":
    case "request-review":
      return target !== undefined && (owner || assigned);
    case "publish":
    case "schedule":
    case "unpublish":
    case "restore":
      return target !== undefined && (owner || (staff.role === "publisher" && assigned));
    case "manage-site":
      return owner;
  }
}

export function isCalendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseInstant(value: string): number {
  const hasClockAndZone = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value);
  return hasClockAndZone && isCalendarDay(value.slice(0, 10)) ? Date.parse(value) : NaN;
}

function releaseWindow(release: ContentRelease | undefined) {
  if (!release) return undefined;
  const startsAt = parseInstant(release.startsAt);
  const endsAt = release.endsAt === undefined ? Infinity : parseInstant(release.endsAt);
  return startsAt < endsAt ? { revisionId: release.revisionId, startsAt, endsAt } : undefined;
}

export function effectiveReleaseId(record: ContentRecord, now: number): string | undefined {
  const scheduled = releaseWindow(record.scheduled);
  const released = scheduled && scheduled.startsAt <= now
    ? scheduled
    : releaseWindow(record.published);
  if (released && released.startsAt <= now && now < released.endsAt) return released.revisionId;
}

export function selectPublishedRevision(
  record: ContentRecord,
  revisions: readonly ContentRevision[],
  now: number,
): ContentRevision | undefined {
  const releasedId = effectiveReleaseId(record, now);
  return revisions.find((revision) => revision.recordId === record.id && revision.id === releasedId);
}

// Call after selecting the effective released revision and resolving its placement.
export function approvedPublicDerivative(
  asset: MediaAsset,
  placement: MediaPlacement,
): string | undefined {
  if (placement.assetId === asset.id && placement.visibility === "public"
      && asset.rights === "cleared" && asset.delivery.visibility === "public") {
    return asset.delivery.approvedDerivativeId;
  }
}
