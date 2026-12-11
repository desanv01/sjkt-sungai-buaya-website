import { readPublishedArchive, readPublishedArchiveImage } from "@/lib/public/published-archive";
import { isPublishedArchiveAsset } from "@/lib/public/released-media";

function missingAsset() {
  return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}

export async function GET(_request: Request, { params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params;
  if (!/^[a-f0-9]{64}\.webp$/u.test(asset)) return missingAsset();
  const archive = await readPublishedArchive();
  if (!await isPublishedArchiveAsset(archive, asset)) return missingAsset();
  const image = await readPublishedArchiveImage(asset, archive?.media[asset]);
  if (!image) return missingAsset();
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(image.length),
      "Cache-Control": "no-cache, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
