import { createHmac } from "node:crypto";
import { getPayload } from "payload";
import { isCmsConfigured } from "../../cms-settings";
import { visiblePublicPathnames } from "./public-metadata";
import { readPublishedArchive } from "./published-archive";
import { readReleaseIndex } from "./read-release-index";

import type { VisitSettings } from "./visit-counter-request";

type VisitTotal = { total: string; started_at: Date | string };

async function getPool() {
  if (!isCmsConfigured()) throw new Error("Visit counter database unavailable");
  const { default: config } = await import("@payload-config");
  const payload = await getPayload({ config });
  return payload.db.pool;
}

function publicTotal(row: VisitTotal) {
  return { total: Number(row.total), startedAt: new Date(row.started_at).toISOString() };
}

export async function readVisitTotal(settings: VisitSettings) {
  const pool = await getPool();
  const { rows } = await pool.query<VisitTotal>(
    "SELECT total, started_at FROM school_visit_totals WHERE mode = $1",
    [settings.mode],
  );
  return rows[0] ? publicTotal(rows[0]) : { total: 0, startedAt: settings.startedAt };
}

export async function recordVisit(settings: VisitSettings, input: unknown, referrer: string) {
  if (typeof input !== "object" || input === null || !("key" in input) || !("pathname" in input)
    || typeof input.key !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(input.key)
    || typeof input.pathname !== "string" || input.pathname.length > 512
    || input.pathname !== new URL(referrer).pathname) return;
  const path = input.pathname;
  if (path.startsWith("/khabar/")) {
    const { readEdition } = await import("../../cms/family");
    const board = await readEdition();
    if (!board?.stories.some(item => "/khabar/" + item.id === path)) return;
  } else {
    const [index, archive] = await Promise.all([readReleaseIndex("ms"), readPublishedArchive()]);
    if (!visiblePublicPathnames(index, archive?.pages ?? []).has(path) && path !== "/carian" && path !== "/galeri") return;
  }

  const pool = await getPool();
  const digest = createHmac("sha256", settings.secret).update(settings.mode + ":" + input.key).digest("hex");
  const { rows } = await pool.query<VisitTotal>(
    "SELECT total, started_at FROM school_record_visit($1, $2, $3)",
    [settings.mode, digest, settings.startedAt],
  );
  return rows[0] && publicTotal(rows[0]);
}