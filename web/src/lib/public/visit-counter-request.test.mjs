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

test("test mode is isolated to a loopback origin and database without a Vercel target", () => {
  const local = visit({}, "http://127.0.0.1:3418");
  const localEnv = {
    SCHOOL_VISITS_MODE: "test", SCHOOL_VISITS_SECRET: env.SCHOOL_VISITS_SECRET,
    SCHOOL_VISITS_START_AT: env.SCHOOL_VISITS_START_AT,
    DATABASE_URL: "postgres://127.0.0.1/visit_fixture",
  };
  assert.equal(getVisitSettings(local, localEnv)?.mode, "test");
  assert.equal(getVisitSettings(visit(), localEnv), undefined);
  assert.equal(getVisitSettings(local, { ...localEnv, VERCEL_ENV: "preview" }), undefined);
  assert.equal(getVisitSettings(local, { ...localEnv, DATABASE_URL: "postgres://remote.example/school" }), undefined);
});

test("eligibility excludes private sessions and routes, bots, speculation and other origins", () => {
  const settings = getVisitSettings(visit(), env);
  assert.equal(eligibleVisit(visit(), settings), true);
  for (const headers of [
    { referer: origin + "/staff/edit" }, { referer: origin + "/admin" },
    { referer: "https://other.example/" }, { referer: "" }, { "sec-fetch-site": "cross-site" },
    { cookie: "lang=ms; vasu-school-token=fixture" }, { cookie: "__Host-vasu-staff-session=fixture" },
    { "user-agent": "Mozilla/5.0 Googlebot" }, { "user-agent": "k6/1 HeadlessChrome" },
    { "sec-purpose": "prefetch;prerender" }, { "next-router-prefetch": "1" },
  ]) assert.equal(eligibleVisit(visit(headers), settings), false, JSON.stringify(headers));
});