import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { archiveOnS3, imageKey, projectionKey, readProjection } from "./archive-store.ts";
import { readPublishedArchive, readPublishedArchiveImage } from "./published-archive.ts";

test("archive keys accept only named releases and content hashes", () => {
  const digest = "a".repeat(64);
  assert.throws(() => imageKey("../" + digest + ".webp"));
  assert.throws(() => projectionKey("unknown", digest));
  assert.throws(() => projectionKey("home", ""));
  assert.equal(imageKey(digest + ".webp"), "school/v1/derivatives/" + digest + ".webp");
});

test("remote reads enforce pins, byte counts, failure isolation and retry", async t => {
  const sha = data => createHash("sha256").update(data).digest("hex");
  const body = JSON.stringify({ version: 1, pages: [], media: {} });
  const bytes = Buffer.from("synthetic");
  const name = sha(bytes) + ".webp";
  const pin = sha(body);
  let corrupt = true;
  const server = createServer((req, res) => {
    const data = req.url.includes("derivatives") ? bytes : Buffer.from(corrupt ? "{}" : body);
    res.writeHead(200, { "content-length": data.length });
    res.end(data);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const old = { ...process.env };
  t.after(() => {
    server.closeAllConnections();
    server.close();
    process.env = old;
  });
  delete process.env.VERCEL;
  Object.assign(process.env, {
    SCHOOL_ARCHIVE_STORAGE: "s3", SCHOOL_ARCHIVE_BUCKET: "example-publication",
    SCHOOL_ARCHIVE_REGION: "us-east-1", SCHOOL_ARCHIVE_ENDPOINT: "http://127.0.0.1:" + server.address().port,
    SCHOOL_ARCHIVE_ACCESS_KEY_ID: "fixture", SCHOOL_ARCHIVE_SECRET_ACCESS_KEY: "fixture",
    SCHOOL_ARCHIVE_PUBLISHED_SITE_SHA256: pin,
  });
  process.env.SCHOOL_CMS_ENABLED = "false";
  assert.throws(() => archiveOnS3(), /publication checks/);
  process.env.SCHOOL_CMS_ENABLED = "true";
  delete process.env.SCHOOL_TEACHER_PREVIEW_DEV;
  await assert.rejects(readPublishedArchive(), /digest mismatch/);
  corrupt = false;
  assert.equal(await readProjection("archive"), body);
  assert.deepEqual((await readPublishedArchive()).pages, []);
  assert.deepEqual(await readPublishedArchiveImage(name, bytes.length), bytes);
  await assert.rejects(readPublishedArchiveImage(name, bytes.length + 1), /length/);
  await assert.rejects(readPublishedArchiveImage("b".repeat(64) + ".webp", bytes.length), /checksum/);
  process.env.VERCEL = "1";
  process.env.SCHOOL_CMS_ENABLED = "true";
  process.env.SCHOOL_ARCHIVE_STORAGE = "local";
  assert.throws(() => archiveOnS3(), /durable/);
});
