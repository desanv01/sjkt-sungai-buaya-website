import { isIP } from "node:net";

export type VisitSettings = { mode: "production" | "test"; origin: string; startedAt: string; secret: string };
const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
const machineAgent = /bot|crawler|spider|preview|headless|lighthouse|pagespeed|monitor|health[- ]?check|uptime|facebookexternalhit|slackbot|pingdom|curl|wget|^node\b|^python\b|^go-http-client/i;

export function getVisitSettings(request: Request, env = process.env): VisitSettings | undefined {
  const mode = env.SCHOOL_VISITS_MODE;
  const secret = env.SCHOOL_VISITS_SECRET?.trim();
  const start = env.SCHOOL_VISITS_START_AT;
  if ((mode !== "production" && mode !== "test") || !secret || secret.length < 32
    || !start || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/u.test(start)) return;
  const time = Date.parse(start);
  // Date.parse rolls invalid dates and 24:00 into the next day.
  if (!Number.isFinite(time) || time > Date.now() || new Date(time).toISOString().slice(0, 19) !== start.slice(0, 19)) return;

  try {
    // Next constructs request.url on the private upstream port. The laptop
    // proxy validates Host and forwards the public loopback port unchanged.
    const origin = new URL(mode === "production" ? env.SCHOOL_PUBLIC_ORIGIN ?? "" : env.SCHOOL_CMS_ORIGIN || request.url);
    const host = request.headers.get("host") ?? new URL(request.url).host;
    if (host.toLowerCase() !== origin.host || origin.username || origin.password) return;
    if (mode === "test") {
      if (!loopback.has(new URL(request.url).hostname) || env.VERCEL || env.VERCEL_ENV || !loopback.has(origin.hostname) || !loopback.has(new URL(env.DATABASE_URL ?? "").hostname)) return;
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
    || /(?:^|;\s*)(?:vasu-school-token|vasu-v3-token|__Host-vasu-(?:v3-)?staff-session)=/u.test(headers.get("cookie") ?? "")) return false;
  if (/prefetch|prerender/i.test([headers.get("purpose"), headers.get("sec-purpose"), headers.get("x-purpose")].join(" "))
    || headers.has("next-router-prefetch") || headers.has("next-router-segment-prefetch") || headers.has("x-middleware-prefetch")) return false;
  const site = headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  try {
    const referrer = new URL(headers.get("referer") ?? "");
    return referrer.origin === settings.origin
      && !/^\/(?:staff|admin|api|school-media|preview|editor|healthz?|_next)(?:\/|$)/iu.test(decodeURIComponent(referrer.pathname))
      && ![...referrer.searchParams.keys()].some(key => /^(?:preview|draft|editor|frame|__next_preview_data)$/i.test(key));
  } catch {
    return false;
  }
}
