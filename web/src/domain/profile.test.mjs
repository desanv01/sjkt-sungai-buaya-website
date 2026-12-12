import assert from "node:assert/strict";
import test from "node:test";
import { orderListedProfiles, profileSearchText, projectPublicProfile, releasedProfileUpdates } from "./profile.ts";

const rawProfile = {
  listed: true,
  displayOrder: 12,
  role: { ms: "Jawatan contoh", ta: "பதவி" },
  biography: { ms: "Biografi contoh" },
  education: { ta: "கல்வி" },
  experience: { ms: "Pengalaman contoh" },
  skills: { ms: "Kemahiran pertama\nKemahiran kedua" },
  authoredUpdates: [3, "4", 3, 6, { id: 7 }],
  account: { role: "owner", email: "internal@example.invalid", salt: "private" },
  name: "Nama dalam ruang kerja",
};

test("profile projection carries only selected public text and accepts Tamil-only optional fields", () => {
  const profile = projectPublicProfile(rawProfile);
  assert.deepEqual(profile, {
    listed: true,
    displayOrder: 12,
    role: { ms: "Jawatan contoh", ta: "பதவி" },
    biography: { ms: "Biografi contoh", ta: undefined },
    education: { ms: "", ta: "கல்வி" },
    experience: { ms: "Pengalaman contoh", ta: undefined },
    skills: { ms: "Kemahiran pertama\nKemahiran kedua", ta: undefined },
    updates: [],
  });
  assert.doesNotMatch(JSON.stringify(profile), /owner|internal|salt|authoredUpdates|ruang kerja/u);
  assert.ok(profileSearchText(profile).includes("கல்வி"));
  assert.doesNotMatch(profileSearchText(profile).join(" "), /internal|salt|ruang kerja/u);
  assert.equal(projectPublicProfile(undefined), undefined);
  assert.deepEqual(projectPublicProfile({ role: "owner", listed: "true", displayOrder: -1 }), { listed: false, updates: [] });
});

test("authored updates preserve staff order and exclude unavailable releases and private metadata", () => {
  const released = new Map([
    ["3", { kind: "activity", pathname: "/aktiviti/contoh", title: { ms: "Aktiviti contoh", private: "internal" },
      date: "2026-01-01", account: "private" }],
    ["4", { kind: "notice", pathname: "/pengumuman/contoh", title: { ms: "Pengumuman contoh" } }],
    ["6", { kind: "profile", pathname: "/direktori/lain", title: { ms: "Profil contoh" } }],
    ["7", { kind: "notice", pathname: "/pengumuman/tidak-dipilih", title: { ms: "Profil contoh" } }],
  ]);
  assert.deepEqual(releasedProfileUpdates({ ...rawProfile, authoredUpdates: [4, 3, 4, 5, 6, { id: 7 }] }, released), [
    { pathname: "/pengumuman/contoh", title: { ms: "Pengumuman contoh", ta: undefined }, date: undefined },
    { pathname: "/aktiviti/contoh", title: { ms: "Aktiviti contoh", ta: undefined }, date: "2026-01-01" },
  ]);
  released.delete("4");
  assert.deepEqual(releasedProfileUpdates(rawProfile, released).map(({ pathname }) => pathname), ["/aktiviti/contoh"]);
});

test("directory respects the release projection, staff opt-in, explicit order and deterministic ties", () => {
  const entry = (slug, name, details = {}, kind = "profile") => ({
    pathname: "/direktori/" + slug, kind, title: { ms: name }, profile: projectPublicProfile(details),
  });
  const lineup = orderListedProfiles([
    entry("tersembunyi", "Tidak tersenarai", { listed: false, displayOrder: 0 }),
    entry("lama", "Profil lama"),
    entry("z", "Contoh B", { listed: true, displayOrder: 2 }),
    entry("c", "Contoh A", { listed: true, displayOrder: 2 }),
    entry("a", "Contoh A", { listed: true, displayOrder: 2 }),
    entry("akhir", "Ujian", { listed: true }),
    entry("pertama", "Pertama", { listed: true, displayOrder: 0 }),
    entry("bukan-profil", "Halaman", { listed: true, displayOrder: 0 }, "page"),
  ]);
  assert.deepEqual(lineup.map(({ pathname }) => pathname), [
    "/direktori/pertama", "/direktori/a", "/direktori/c", "/direktori/z", "/direktori/akhir",
  ]);
  assert.ok(lineup.every((entry) => !("profile" in entry)));
});
