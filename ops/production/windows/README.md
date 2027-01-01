# Local Windows database and storage trial

This folder contains an offline restoration check for PostgreSQL 17.12 and SeaweedFS 4.57 on Windows. It uses Node 24, the school's installed web dependencies and PowerShell 7.4 or later. Run from the school workspace. Keep downloaded binaries, the private state and all receipts outside version control.

## Synthetic tests

The unit tests require no school data or live processes. In the local release checkout the scripts are under `ops/production/windows`. Run from the school workspace with local environment variables pointing to the Node executable, release checkout and private native root.

```powershell
$node = $env:SCHOOL_NODE
$tools = Join-Path $env:SCHOOL_RELEASE_ROOT 'ops/production/windows'
$native = $env:SCHOOL_NATIVE_ROOT
& $node --test --test-concurrency=1 "$tools/profile.test.cjs" "$tools/restore.test.cjs" "$tools/proof.test.cjs"
```

For a fresh private binary staging folder only, supply the reviewed EDB and SeaweedFS Windows archives as `pg.zip` and `weed.zip`. Run `& "$tools/Expand-Trial.ps1" -Directory $native` once. This checks archive SHA-256 values, extracts a selected runtime into an unoccupied directory and refuses to replace an existing one. The runner verifies hashes of the six executables it uses and a combined digest covering the paths and contents of all 727 extracted files. This includes DLLs, extension manifests and configuration templates. Child processes use the new restricted directory as their working directory.

An explicit, isolated smoke test is available via `& $node "$tools/trial.cjs" $native ([Environment]::ProcessPath)`. It uses random per-run credentials and fabricated records only. It tests SQL CRUD, the web role's DDL denial, a failed password, a logical database export and restore, Unicode data and signed storage reads. It requests a fast database shutdown and deliberately ends its own synthetic object process before checking persistence. Always check the final result and released ports. The test creates a new trial directory each time.

## Local isolation

| Component | IPv4 loopback only |
| --- | --- |
| PostgreSQL | 35473 |
| S3 | 38373 |
| Storage master, volume and filer | 38474, 38375, 38376 |
| Internal gRPC | 48474, 48375, 48376, 48373 |

The runner checks available ports before starting, creates a fresh directory with inheritance removed and a grant for the current Windows user. The local system and administrators may retain explicit access. It checks the ports again before each launch, and generates an ephemeral per-run certificate authority and client certificate in that directory. No certificate is imported into a Windows store. The seven storage management and gRPC listeners must accept the run's trusted client and reject connections without a client certificate. Every listener must match the exact expected process and loopback port. No admin UI, optional catalog, external telemetry or WebDAV is required. PostgreSQL requires SCRAM, UTF-8, built-in C.UTF-8 collation, Malaysia time and data checksums. Review source collation and extension compatibility separately for real data.

The database gets separate administrator, migration and application roles. S3 credentials are private to the import process. The parent process passes only a restricted environment to each child. The transient database password file exists only during initialization. Treat all private trial logs and files as sensitive. Logs produced by the binaries can include object paths and access identifiers. Never commit them.

## Guarded internal-copy restore

The import is opt-in and requires the exact selected snapshot ID in `SCHOOL_NATIVE_RESTORE_ID` plus the explicit `--restore-internal` argument following the shell path in the smoke test command. Use it only in a separately authorised offline run. Keep the local path mapping in an operator-controlled `restore-profile.json` within the private trial root. Its `native`, `state` and `receipt` fields are paths relative to the school workspace for the private native directory, protected state and approved source summary. All three must resolve outside the release checkout. The protected backup policy supplies the approved destination and marker digest. The runner checks the D volume, requires its real path to match the approved directory, and verifies distinct Windows disk numbers for the source and copy. Missing, ambiguous or inaccessible partition information stops the operation. Never put decryption keys on the command line.

The runner requires the fixed school working directory layout, the approved internal D volume and identity marker, a matching local recovery key, matching hashes of the encrypted release and dump receipts and the full authenticated snapshot verification. It requires at least 2 GiB of available RAM at resource checkpoints and 40 GiB of disk space beyond the restoration budget. The budget includes archive bytes, object bytes and 1 GiB for database and temporary storage. A free-space ratio below 10% appears separately as a disk advisory. It cannot target a supplied database, storage endpoint, existing state folder or alternate backup drive.

The runner creates a fresh restricted restore directory. After the transport checks, both buckets must be empty and deny anonymous requests. Every restored object must match its content type, metadata, size and SHA-256. The database must be empty before a single-transaction logical restore as the migration role. The checks compare table ownership, every row digest, migration order, sequences, roles, grants and default permissions. The archive and fonts are copied with exclusive creation and read-back hashes. After the isolated processes restart, the database and object checks run again. Storage status may respond before object reads work. Only transient read failures can retry, up to three attempts. A permission or checksum mismatch stops the run.

Success produces a private `result.json` after both processes exit and the ports are free. A failed run retains the isolated evidence for inspection. Do not reuse partial state. This disposable proof covers database and storage recovery. Application workflows remain a separate test.

## Review the evidence without launching anything

Supply the private run receipt and approved source summary as the two file arguments. Keep both files outside this checkout.

```powershell
& $node "$tools/proof.cjs" $resultFile $approvedSummaryFile
```

1. Check the process exit code and require `verified` to be true. The checker compares the selected snapshot, time, archive totals, ordered slide hash, memory and capacity floors, two rounds of data checks, transport proofs, signed read-back completion and port release. Review any disk advisory.
2. Compare the two database summaries. This profile expects three SQL roles, four web grants per application table, no web schema creation, default migration grants and checksums enabled. The import verifies row hashes using UTC JSON values. For grants and sequences, sort order can vary with the OS collation. The comparison retains every value and duplicate. A receipt with `fullDefaultChecks: false` tested only INSERT on a newly created table and USAGE on its sequence. Existing table grants and sequence privileges are checked separately. Updated runs require SELECT, INSERT, UPDATE and DELETE on a new table and USAGE and SELECT on its sequence in both passes.
3. Confirm that each storage pass checks both bucket inventories and each object's byte count, hash, metadata and content type. A successful status response alone is insufficient. Wait for signed reads and require anonymous denials. The importer must stop on a privacy mismatch.
4. Confirm independent cleanup. Both local processes must have exited, every reserved port must be free and the temporary initialization password file must be gone. Keep the run folder protected. The receipt checker verifies consistency only. It cannot authenticate a replacement receipt or reconstruct missing data.

In the local qualification run, all 46 application tables, 27 sequences, 18 migrations, 184 grants and 15 private objects matched after the isolated processes restarted. The pending bucket was empty. Both passes checked client certificate acceptance and rejection on seven auxiliary ports. The full run took 52.914 seconds. The second signed object comparison took 14.899 seconds on its first attempt. These timings describe one local restore. The recorded run used the earlier two default-grant checks. The expanded default-grant probe, full runtime inventory pinning and isolated child working directory were added afterwards. The archived run has not been repeated with those changes.
