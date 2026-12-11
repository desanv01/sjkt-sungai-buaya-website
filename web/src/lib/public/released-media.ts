import { readPublishedHome } from "./published-home";
import { readReleaseSource } from "./read-release-index";
import { effectiveArchive, homeArchiveAssetNames } from "./release-routing";
import type { PublishedArchiveProjection } from "./published-archive";

function effectiveMediaNames(archive: ReturnType<typeof effectiveArchive>) {
  const names = new Set<string>();
  for (const { sections } of archive) {
    for (const { items } of sections) {
      for (const item of items) {
        const placements = item.kind === "gallery" ? item.slides
          : item.kind === "inline" || item.kind === "background" ? [item] : [];
        for (const { image } of placements) {
          if (!image) continue;
          for (const { src } of [image, ...image.variants]) {
            const name = /^\/school-media\/archive\/([a-f0-9]{64}\.webp)$/u.exec(src)?.[1];
            if (name) names.add(name);
          }
        }
      }
    }
  }
  return names;
}

let cachedVisibility: {
  projection: PublishedArchiveProjection | null;
  revision: number;
  mountedKey: string;
  visible: Promise<{ revision: number; names: ReadonlySet<string> }>;
} | undefined;

export async function isPublishedArchiveAsset(projection: PublishedArchiveProjection | null, asset: string) {
  const source = await readReleaseSource();
  if (!source) return Boolean(projection && Object.hasOwn(projection.media, asset));

  const { home } = await readPublishedHome();
  const mountedKey = JSON.stringify(homeArchiveAssetNames(new Map(), home));

  // Every request polls one small publication-revision record. Older or shared derivative bytes
  // stay on disk, and become available only while referenced by an effective public page.
  for (let attempt = 0; attempt < 3; attempt++) {
    const revision = await source.revision();
    if (cachedVisibility?.projection !== projection || cachedVisibility.revision !== revision || cachedVisibility.mountedKey !== mountedKey) {
      cachedVisibility = {
        projection,
        revision,
        mountedKey,
        visible: source.snapshot("ms", home).then((snapshot) => {
          const names = effectiveMediaNames(effectiveArchive(snapshot.routes, projection?.pages ?? []));
          for (const name of homeArchiveAssetNames(snapshot.routes, home)) {
            if (projection && Object.hasOwn(projection.media, name)) names.add(name);
          }
          return { revision: snapshot.revision, names };
        }),
      };
    }
    const entry = cachedVisibility;
    let visible;
    try {
      visible = await entry.visible;
    } catch (error) {
      if (cachedVisibility === entry) cachedVisibility = undefined;
      throw error;
    }
    if (visible.revision === revision) return visible.names.has(asset);
    if (cachedVisibility === entry) cachedVisibility = undefined;
  }
  throw new Error("The public archive changed during the media visibility check.");
}
