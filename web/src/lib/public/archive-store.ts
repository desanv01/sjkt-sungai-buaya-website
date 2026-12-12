import { createHash } from "node:crypto";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";

export type ProjectionName = "archive" | "home" | "artwork";
const names = { archive: "published-site", home: "published-home", artwork: "bound-public-projection" } as const;

export function archiveOnS3() {
  const mode = process.env.SCHOOL_ARCHIVE_STORAGE;
  if (mode === "s3") {
    if (process.env.SCHOOL_CMS_ENABLED !== "true" || process.env.SCHOOL_TEACHER_PREVIEW_DEV === "1") {
      throw new Error("The release archive requires live publication checks.");
    }
    return true;
  }
  if ((mode && mode !== "local") || (process.env.VERCEL === "1" && process.env.SCHOOL_CMS_ENABLED === "true")) {
    throw new Error("A hosted school CMS requires durable archive storage.");
  }
  return false;
}

export function projectionKey(name: ProjectionName, sha: string) {
  if (!Object.hasOwn(names, name) || !/^[a-f0-9]{64}$/.test(sha)) throw new Error("Invalid school release digest.");
  return "school/v1/" + names[name] + "/" + sha + ".json";
}

export function imageKey(file: string) {
  if (!/^[a-f0-9]{64}\.webp$/.test(file)) throw new Error("Invalid school derivative key.");
  return "school/v1/derivatives/" + file;
}

function setting(name: string) {
  const value = process.env["SCHOOL_ARCHIVE_" + name];
  if (!value) throw new Error("Missing school archive setting " + name);
  return value;
}

export function archiveConnection() {
  const endpoint = new URL(setting("ENDPOINT"));
  const local = endpoint.hostname === "127.0.0.1" && !process.env.VERCEL;
  if ((endpoint.protocol !== "https:" && !(local && endpoint.protocol === "http:")) ||
      endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error("Invalid school archive endpoint.");
  const bucket = setting("BUCKET");
  if (bucket === process.env.S3_BUCKET) throw new Error("Keep published derivatives separate from staff originals.");
  const client = new S3Client({
    endpoint: endpoint.href, region: setting("REGION"), forcePathStyle: true, maxAttempts: 3,
    credentials: { accessKeyId: setting("ACCESS_KEY_ID"), secretAccessKey: setting("SECRET_ACCESS_KEY") },
  });
  return { client, bucket };
}

let remote: ReturnType<typeof archiveConnection> | undefined;
async function object(key: string, limit: number) {
  const { client, bucket } = remote ??= archiveConnection();
  const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: AbortSignal.timeout(15000) });
  if (!result.Body || !result.ContentLength || result.ContentLength > limit) {
    if (result.Body && "destroy" in result.Body) result.Body.destroy();
    throw new Error("Unexpected school object length.");
  }
  const bytes = Buffer.from(await result.Body.transformToByteArray());
  if (bytes.length !== result.ContentLength) throw new Error("Truncated school archive object.");
  return bytes;
}

const projections = new Map<ProjectionName, { key: string; value: Promise<string> }>();
export async function readProjection(name: ProjectionName) {
  const digest = setting(names[name].replaceAll("-", "_").toUpperCase() + "_SHA256");
  const key = projectionKey(name, digest);
  const cached = projections.get(name);
  if (cached?.key === key) return cached.value;
  const value = object(key, 32 * 1024 * 1024).then(bytes => {
    if (createHash("sha256").update(bytes).digest("hex") !== digest) throw new Error("School projection digest mismatch.");
    return bytes.toString("utf8");
  });
  projections.set(name, { key, value });
  try {
    return await value;
  } catch (error) {
    if (projections.get(name)?.value === value) projections.delete(name);
    throw error;
  }
}

// The route checks current membership before reading bytes. Its existing reader verifies the checksum.
export function readDerivative(file: string, length?: number) {
  return object(imageKey(file), Math.min(length ?? 0, 12 * 1024 * 1024));
}
