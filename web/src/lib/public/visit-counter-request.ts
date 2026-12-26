import { isIP } from "node:net";

export type VisitSettings = { mode: "production" | "test"; origin: string; startedAt: string; secret: string };
const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
const machineAgent = /bot|crawler|spider|preview|headless|lighthouse|pagespeed|monitor|curl|wget|^node\b|^python\b|^go-http-client/i;

export function getVisitSettings(request: Request, env = process.env): VisitSettings | undefined {
  const mode = env.SCHOOL_VISITS_MODE;
  const secret = env.SCHOOL_VISITS_SECRET?.trim();
  const start = env.SCHOOL_VISITS_START_AT;
  if ((mode !== "production" && mode !== "test") || !secret || secret.length < 32
    || !start || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/u.test(start)) return;
  const time = Date.parse(start);
  if (!Number.isFinite(time) || time > Date.now()) return;

  try {
    const origin = new URL(mode === "production" ? env.SCHOOL_PUBLIC_ORIGIN ?? "" : request.url);
    const host = request.headers.get("host") ?? new URL(request.url).host;
    if (host.toLowerCase() !== origin.host || origin.username || origin.password) return;
    if (mode === "test") {
      if (env.VERCEL || env.VERCEL_ENV || !loopback.has(origin.hostname) || !loopback.has(new URL(env.DATABASE_URL ?? "").hostname)) return;
    } else if (env.NODE_ENV !== "production" || (env.VERCEL_ENV && env.VERCEL_ENV !== "production")
      || env.SCHOOL_TEACHER_PREVIEW_DEV === "1" || origin.protocol !== "https:"
      || origin.pathname !== "/" || origin.port || origin.search || origin.hash
      || !/\.[a-z][a-z0-9-]*$/u.test(origin.hostname) || origin.hostname.endsWith(".localhost")
      || isIP(origin.hostname) || origin.hostname.endsWith(".vercel.app")) return;

    return { mode, origin: origin.origin, startedAt: new Date(time).toISOString(), secret };
  } catch {
    return;
  }
}

export function eligibleVisit(request: Request, settings: VisitSettings): boolean {
  const { headers } = request;
  const agent = headers.get("user-agent");
  if (!agent || machineAgent.test(agent) || headers.has("authorization")
    || /(?:^|;\s*)(?:vasu-school-token|vasu-v3-token|__Host-vasu-staff-session)=/u.test(headers.get("cookie") ?? "")) return false;
  if (/prefetch|prerender/i.test([headers.get("purpose"), headers.get("sec-purpose"), headers.get("x-purpose")].join(" "))
    || headers.has("next-router-prefetch")) return false;
  const site = headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  try {
    const referrer = new URL(headers.get("referer") ?? "");
    return referrer.origin === settings.origin
      && !/^\/(?:staff|admin|api|school-media)(?:\/|$)/u.test(referrer.pathname);
  } catch {
    return false;
  }
}
