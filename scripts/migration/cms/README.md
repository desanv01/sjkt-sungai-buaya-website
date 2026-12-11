# Editable archive import

This operator CLI consumes the version-1 published archive projection and its reconciliation receipt. It creates ordinary `school-content` revisions through the CMS. Editorial roles, review, publication, withdrawal, restore, and the existing public media resolver carry through.

## Validate and import

From the checkout root, validate the input without connecting to Payload.

```text
node scripts/migration/cms/import-published-archive.mjs --projection <file> --receipt <file>
```

Apply the reviewed CMS migrations first. Use the environment file for the intended CMS and provide its exact database name and an active owner ID. The importer records changes under that owner.

```text
node --env-file=<cms-env> --import ./web/node_modules/tsx/dist/loader.mjs scripts/migration/cms/import-published-archive.mjs --projection <file> --receipt <file> --apply --target-database <name> --owner-id <id>
```

Import defaults to drafts. `--initial-publish` is an explicit seed option for already approved public pages on a prepared target. Updates to existing archive records are staged for review. An existing curated homepage at `/` is adopted through the CMS's guarded draft operation, preserving its curated fields and any prior public release.

One transaction covers one page. The optional `--max-pages` can stop at a deliberate checkpoint. Repeat the same command to resume or verify a stable replay. An unfinished transaction rolls back. A divergent teacher edit or removal of an edited row produces a conflict and leaves the affected record intact. The report identifies conflicts by route and stable row key. Exit code `2` means the report contains conflicts.

Keep the projection inputs, sample credentials, source snapshots, and any production report in ignored operator storage. The importer stores the validated page layout and uses its approved photo references through the unchanged archive media resolver.

## Synthetic tests

```text
node --test scripts/migration/cms/archive-model.test.mjs
```

The **Synthetic editable archive import** Actions job runs the model tests and the integration rehearsal with disposable Compose services. Run the same fixture locally with:

~~~text
node scripts/migration/cms/run-fixture-compose.mjs
~~~

To supply fixture services yourself, the integration test requires a fresh loopback PostgreSQL database named `school_import_fixture_<12 hexadecimal characters>` and a separate loopback S3-compatible bucket with the same name using hyphens. Supply the normal CMS environment through a private fixture file and set `SCHOOL_CMS_SCHEMA_PUSH=false`. The test applies the reviewed CMS migrations and generates three synthetic pages and temporary staff credentials.

```text
node --env-file=<fixture-env> --import ./web/node_modules/tsx/dist/loader.mjs scripts/migration/cms/editable-import.integration.mjs
```

The integration test exercises guarded homepage adoption, interruption before commit, deterministic replay, role-scoped text and caption editing, publication, conflicting future source updates, durable withdrawal, and version restore.
