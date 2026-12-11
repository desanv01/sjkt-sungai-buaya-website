"use client";

import { useState } from "react";
import Image from "next/image";
import type { PublicImage } from "../../lib/public/content";

export function SchoolImage({
  image, sizes, featured = false,
}: { image: PublicImage; sizes: string; featured?: boolean }) {
  const [failedSrc, setFailedSrc] = useState<string>();
  if (!image.src || failedSrc === image.src) {
    return (
      <div className="school-image-fallback" style={{ aspectRatio: image.width / image.height }} role="img" aria-label={image.alt} lang="ms">
        {image.alt}
      </div>
    );
  }
  return (
    <Image
      src={image.src}
      alt={image.alt}
      lang="ms"
      width={image.width}
      height={image.height}
      sizes={sizes}
      loading={featured ? "eager" : "lazy"}
      fetchPriority={featured ? "high" : undefined}
      unoptimized={!image.src.startsWith("/school-media/") || image.src.startsWith("/school-media/archive/")}
      onError={() => setFailedSrc(image.src)}
    />
  );
}
