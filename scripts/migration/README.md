# Published archive migration

Run these tools from the school repository root after installing the locked dependencies in `web`. The projection reads the approved route map in `web/src/domain/legacy-routes.json` and uses the locked Sharp dependency to build WebP derivatives. The source inputs are checksum-verified published image files. Their equivalence to the owner’s camera originals remains unverified.

1. Inspect an authorized normalized inventory with `node scripts/migration/inspect-published-inventory.mjs <inventory.json>`. The report checks stable identities, counts and the source order of pages, sections, galleries and slides.
2. Put reviewed inputs in the ignored `.school-local/source/` directory. Supply `inventory.json`, the published raster files and their reference, length and SHA-256 in `published-images.json`. Supply `published-sample.json` for reviewed intake overrides and the pinned greeting entry, which uses a null asset reference.
3. Run `node scripts/migration/project-published-school.mjs`. The output directory contains `published-site.json`, `reconciliation.json`, `derivatives/` and `image-cache-v1/`. Repeating the command with the same inputs reuses valid derivatives and regenerates missing derivatives. Check counts, deferred video references and unresolved placements in the reconciliation report. Published image files listed in intake must be present and must match their recorded lengths and digests.
4. Use `--intake-prefix <name> --output-prefix <name>` to rehearse with separate subdirectories of the ignored source and migration folders. `--allow-missing` requires a separate `--output-prefix` and permits unresolved image mappings in that preview. Every listed published image file still needs to pass validation.

The responsive output keeps the V1 widths of 480, 960 and 2,048 pixels and adds a 384 px candidate. Widths are limited to the oriented original dimensions. The existing cache supplies any variants with verified bytes. An upgrade generates the new width where needed, and recovery recreates a missing or corrupt derivative from the approved original while keeping the other verified file identities and the full-size image path.

## Editorial attachments

Run the following commands after a complete projection in the default local directories.

- `node scripts/migration/bind-image-alternatives.mjs` reads the hash-keyed review catalogue in `.school-local/artwork-intake/` and review dispositions from `.school-local/alt-review/a.json`, `b.json` and `c.json`. Each row supplies `sha256`, `altMs`, `kind` and `review`. Only verified non-decorative descriptions reach `image-alternatives.json`. The binder checks the reviewed published image file and its derivative before emitting a placement-level entry. Source captions stay in the archive projection.
- `node scripts/migration/artwork/project-transcripts.mjs <manifest.json> <public-review.json> <public-projection.json>` filters verified passages in reading order and pins them to approved placements. Keep these inputs and the filtered output in `.school-local/artwork-intake/` when using the default binder.
- `node scripts/migration/bind-artwork-transcripts.mjs` checks the filtered passages against the approvals and the current archive. It writes `bound-public-projection.json` beside the filtered output and reports placements needing review.

Keep source captures, originals, reviewed text and generated output in the ignored local directories. The synthetic regression suite runs with `node --test scripts/migration/migration.test.mjs`. It creates its own temporary workspace with generated pixels, illustrative routes and authored test copy.
