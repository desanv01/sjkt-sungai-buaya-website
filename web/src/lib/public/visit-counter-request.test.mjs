import assert from "node:assert/strict";
import { test } from "node:test";
import { eligibleVisit, getVisitSettings } from "./visit-counter-request.ts";

const origin = "https://school.example";
const env = {
  NODE_ENV: "production", VERCEL_ENV: "production", SCHOOL_VISITS_MODE: "production",
  SCHOOL_PUBLIC_ORIGIN: origin, SCHOOL_VISITS_SECRET: "s".repeat(32),
  SCHOOL_VISITS_START_AT: "2025-01-02T12:00:00Z",
};

function visit(headers = {}, host = origin) {
  return new Request(host + "/api/visits", {
    headers: {
      "user-agent": "Mozilla/5.0 Firefox/140", referer: host + "/galeri", "sec-fetch-site": "same-origin",
      ...headers,
    },
  });
}

test("visit totals only turn on for the configured public origin after launch", () => {
  assert.equal(getVisitSettings(visit(), {})?.mode, undefined);
  assert.equal(getVisitSettings(visit(), env)?.mode, "production");
  assert.equal(getVisitSettings(visit({}, "https://preview.example"), env), undefined);
  assert.equal(getVisitSettings(visit(), { ...env, NODE_ENV: "development" }), undefined);
  assert.equal(getVisitSettings(visit(), { ...env, VERCEL_ENV: "preview" }), undefined);
  assert.equal(getVisitSettings(visit(), { ...env, VERCEL_ENV: "development" }), undefined);
  assert.equal(getVisitSettings(visit(), { ...env, SCHOOL_TEACHER_PREVIEW_DEV: "1" }), undefined);
  assert.equal(getVisitSettings(visit(), { ...env, SCHOOL_VISITS_START_AT: "2099-01-01T00:00:00Z" }), undefined);
});

test("invalid launch dates cannot silently roll into another day", () => {
  for (const start of ["2025-02-29T16:00:00Z", "2025-01-02T24:00:00Z", "2025-04-31T00:00:00Z"]) {
    assert.equal(getVisitSettings(visit(), { ...env, SCHOOL_VISITS_START_AT: start }), undefined);
  }
  const leap = getVisitSettings(visit(), { ...env, SCHOOL_VISITS_START_AT: "2024-02-29T16:00:00.1Z" });
  assert.equal(leap?.startedAt, "2024-02-29T16:00:00.100Z");
});

test("test mode is isolated to a loopback origin and database without a Vercel target", () => {
  const local = visit({}, "http://127.0.0.1:3418");
  const localEnv = {
    SCHOOL_VISITS_MODE: "test", SCHOOL_VISITS_SECRET: env.SCHOOL_VISITS_SECRET,
    SCHOOL_VISITS_START_AT: env.SCHOOL_VISITS_START_AT,
    DATABASE_URL: "postgres://127.0.0.1/visit_fixture",
  };
  assert.equal(getVisitSettings(local, localEnv)?.mode, "test");
  const throughProxy={...localEnv,SCHOOL_CMS_ORIGIN:"http://127.0.0.1:3433"};
  const forwarded=visit({host:"127.0.0.1:3433",referer:"http://127.0.0.1:3433/"},"http://127.0.0.1:3434");
  assert.equal(getVisitSettings(forwarded,throughProxy)?.origin,throughProxy.SCHOOL_CMS_ORIGIN);
  assert.equal(getVisitSettings(local,throughProxy),undefined);
  assert.equal(getVisitSettings(visit({host:"127.0.0.1:3433"}),throughProxy),undefined);
  assert.equal(getVisitSettings(visit(), localEnv), undefined);
  assert.equal(getVisitSettings(local, { ...localEnv, VERCEL_ENV: "preview" }), undefined);
  assert.equal(getVisitSettings(local, { ...localEnv, DATABASE_URL: "postgres://remote.example/school" }), undefined);
});

test("eligibility excludes private sessions and routes, bots, speculation and other origins", () => {
  const settings = getVisitSettings(visit(), env);
  assert.equal(eligibleVisit(visit(), settings), true);
  for (const headers of [
    { referer: origin + "/?preview=true" }, { referer: origin + "/galeri?draft=yes" },
    { referer: origin + "/healthz" }, { referer: origin + "/%73taff/preview/home/frame" },
    { cookie: "lang=ta; __Host-vasu-v3-staff-session=fixture" }, { cookie: "vasu-v3-token=fixture" },
    { "next-router-segment-prefetch": "1" }, { "user-agent": "ELB-HealthChecker/2.0" },
    { referer: origin + "/staff/edit" }, { referer: origin + "/admin" },
    { referer: "https://other.example/" }, { referer: "" }, { "sec-fetch-site": "cross-site" },
    { cookie: "lang=ms; vasu-school-token=fixture" }, { cookie: "__Host-vasu-staff-session=fixture" },
    { "user-agent": "Mozilla/5.0 Googlebot" }, { "user-agent": "k6/1 HeadlessChrome" },
    { "sec-purpose": "prefetch;prerender" }, { "next-router-prefetch": "1" },
  ]) assert.equal(eligibleVisit(visit(headers), settings), false, JSON.stringify(headers));
});