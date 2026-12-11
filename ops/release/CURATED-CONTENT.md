# Curated public release annex

This annex preserves the approved homepage and motto, the artwork transcript projection, and placement-bound Malay image descriptions. It references the approved banner and the ordered activity photos by their archive derivative checksums. The verified school fixture contains four image placements. The activity list may be empty or reuse an approved image. The archive restore already owns those image bytes. The annex contains only its manifest and the three approved JSON projections.

## Pack the approved projections

Use the school repository root and Node 24. The output parent must exist and the output directory must be new. The archive directory must contain the reviewed published-site.json, published-home.json and derivatives directory. The companion alt text and artwork projections can be absent. Pass the generated bound artwork projection, never its raw review or source catalog.

```powershell
node ops/release/curated-public.mjs pack .school-local/migration .school-local/artwork-intake/bound-public-projection.json .school-local/evidence/curated-recovery/bundle-v1
```

The manifest identifies the exact archive JSON bytes and each curated companion. The ordered home image references carry their checksum, byte length and displayed dimensions. The tool checks each alt and artwork binding against its ordered placement and primary derivative, and verifies that the homepage images exist with their expected contents.

## Restore a fresh runtime

Rebuild the complete approved archive with the separate archive recovery process first. Supply its runtime directory to the annex tool. A different archive manifest fails the restore even if the route count matches.

```powershell
node ops/release/curated-public.mjs restore .school-local/migration/restore-final .school-local/evidence/curated-recovery/bundle-v1 .school-local/evidence/curated-recovery/runtime-v1
```

Set the deployment's SCHOOL_PUBLISHED_ARCHIVE_DIR to the restored runtime's archive directory. Set SCHOOL_PUBLISHED_ARTWORK_FILE to its artwork/bound-public-projection.json even if this optional file is absent. The loader then treats the companion as empty without reading a previous checkout's defaults. The homepage and alt companions are already beside published-site.json. The homepage reads its approved WebP photos through /school-media/archive, so these assets do not depend on the app build folder or a copy of the original school photos. Keep the restored runtime directory separate from the app's .next directory.

The tool verifies each restored derivative against the independently rebuilt archive allowlist. Promotion happens in one directory rename. A failure leaves any previous runtime untouched and removes the unpublished staging directory after writes settle. A successful restore creates a new slot. Switch the app's configured paths only after the new slot has passed verification and retain the previous configuration for rollback.

## Rebind a reviewed responsive-media revision

When a reviewed archive adds responsive sizes without changing the primary derivative of a previously described placement, reuse the vetted annex with the new archive manifest.

```powershell
node ops/release/curated-public.mjs rebind <new-archive-dir> <verified-v1-bundle-dir> <new-bundle-dir>
```

An incremental stage may contain only new derivatives. Add --base <rebuilt-predecessor-dir> to both commands in that case. Rebind verifies that the predecessor manifest matches the original annex. Restore uses a predecessor fallback only for a missing staged digest that is present with the same byte length in the predecessor allowlist. It verifies the actual bytes in either location before promotion.
Rebind continues only if the ordered homepage image bindings and each existing caption or alt placement still match their original derivative digests. The three companion files preserve their exact bytes. A changed primary image or placement requires a newly approved caption or description before packing a new annex.

The digital manifest checksums validate byte identity, while approval comes from the reviewed projection inputs. Keep the source/CMS backups, school credentials and raw image or transcript reviews out of the annex.

The local regression suite runs with node --test ops/release/curated-public.test.mjs. The synthetic files test manifest binding, optional companions, staged failure cleanup, racing writers and the rejection of a changed or unapproved artwork placement.
