import { readVisitTotal, recordVisit } from "@/lib/public/visit-counter";
import { eligibleVisit, getVisitSettings } from "@/lib/public/visit-counter-request";

export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store" };
const empty = (status = 204) => new Response(null, { status, headers });

export async function GET(request: Request) {
  const settings = getVisitSettings(request);
  if (!settings || !eligibleVisit(request, settings)) return empty();
  try {
    return Response.json(await readVisitTotal(settings), { headers });
  } catch {
    return empty(503);
  }
}

async function readInput(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError("Missing request body");
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(body + decoder.decode()) as unknown;
    bytes += value.byteLength;
    if (bytes > 1024) {
      void reader.cancel().catch(() => undefined);
      throw new RangeError("Request body is too large");
    }
    body += decoder.decode(value, { stream: true });
  }
}

export async function POST(request: Request) {
  const settings = getVisitSettings(request);
  if (!settings || !eligibleVisit(request, settings)) return empty();
  if (request.headers.get("origin") !== settings.origin) return empty(403);
  if (request.headers.get("content-type") !== "application/json") return empty(415);

  try {
    const input = await readInput(request);
    const result = await recordVisit(settings, input, request.headers.get("referer") ?? "");
    return result ? Response.json(result, { headers }) : empty();
  } catch (error) {
    return empty(error instanceof SyntaxError ? 400 : error instanceof RangeError ? 413 : 503);
  }
}