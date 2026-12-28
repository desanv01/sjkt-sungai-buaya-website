// The caller reads the authoritative revision (including due publications) for
// every request. Share only completed public projections and in-flight reads.
// A mounted source change, a release or a different locale requires a fresh read.
export function revisionSnapshots<T extends { revision: number }>() {
  type Entry = { revision: number; baseline: string; result: Promise<T> };
  const stores = new WeakMap<object, Map<string, Entry>>();
  return async (store: object, locale: string, revision: number, baseline: string, read: () => Promise<T>) => {
    let entries = stores.get(store);
    if (!entries) {
      entries = new Map();
      stores.set(store, entries);
    }
    let entry = entries.get(locale);
    if (!entry || entry.revision !== revision || entry.baseline !== baseline) {
      entry = { revision, baseline, result: read() };
      entries.set(locale, entry);
    }
    try {
      const snapshot = await entry.result;
      // A publish may commit between reading the revision and opening the
      // repeatable-read transaction. Never retain it under the earlier key.
      if (snapshot.revision !== revision && entries.get(locale) === entry) entries.delete(locale);
      return structuredClone(snapshot);
    } catch (error) {
      if (entries.get(locale) === entry) entries.delete(locale);
      throw error;
    }
  };
}
