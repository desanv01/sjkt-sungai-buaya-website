# Private backup and recovery

Run the Windows commands in the school folder with the pinned Node 24.24.0 executable. Only the school operator has the protected `.school-local/v3-run` kit. Keep that kit, rehearsal files, logs, account material, keys and all snapshots out of Git and outside web roots. The public tools work with a separately supplied, authorised set.

## Routine checks

```powershell
$node = '.\.cache\toolchain\node_modules\node\bin\node.exe'
& $node .school-local/v3-run/phase5-backup.cjs status
& $node .school-local/v3-run/phase5-backup.cjs check
& $node .school-local/v3/ops/laptop/backup.cjs inventory
& $node .school-local/v3-run/phase5-backup.cjs verify $snapshotId
```

Use the exact ID from the receipt. Status reports receipt age. Verify reads every authenticated byte. Inventory reports build ID, package pins, lockfile, migrations, configuration, container image and font hashes. Record it privately with the matching school source revision and any local modifications. The build ID identifies the installed build. Files under development can differ from that build.

The Windows watchdog calls `phase5-backup.cjs scheduled` after a healthy check. Enable it only after agreeing on a daily maintenance window. Set the following private file in the operator state directory, `private/phase5-backup-policy.json`.

```json
{"approved":true,"window":"02:00-05:00","timeZone":"Asia/Kuala_Lumpur"}
```

A missing policy defers automatic capture. During the agreed window it allows one verified capture per local day, with the final ten minutes reserved for finishing and returning to service. A missed start retries at the next healthy check inside the window. After a failed export the scheduler backs off for 30 minutes. If the entire window passes, a dated warning remains when the last good set exceeds 24 hours. Arrange a quiet manual capture or keep the machine awake for the next window. The watchdog needs the Windows operator session and Docker. No new task is installed by these scripts.

- `STAFF_ACTIVE` means there is a valid login, a pending sign-in, recent editing activity, a recent document lock or an unfinished unexpired upload. Ask staff to save and sign out. Local sign-in can remain valid for four hours after closing the browser. Google sessions expire after four hours or 30 minutes idle. Existing historical drafts and expired uploads stay in the backup.
- `WRITER_ACTIVE` means another connection may still write. Wait for it to finish. A stopped service or manual maintenance hold always blocks automatic capture.
- `LOW_SPACE` blocks the copy. Capture projects database size twice plus the published archive and both object buckets, with 25% margin, 256 MiB overhead and a 20 GiB reserve. Restore protects 20 GiB after projected archive size and 1 GiB overhead. Above 90% usage investigate recording, temporary, Docker and retained-build capacity even if the byte reserve passes. Never prune automatically.
- `EXPORT_FAILED` or `EXPORT_TIMEOUT` means inspect the latest completed receipt and service status. Five-minute exporter timeout, failed verification and a failed dependency all return control to the supervisor. `RESUME_FAILED` leaves maintenance active. Diagnose, correct dependencies or revert the build before `maintenance-end`. A crash or power loss may require the same manual recovery. Never delete a hold merely to clear a warning.

When an operator has confirmed a quiet interval, `phase5-backup.cjs capture` requests the same maintenance lock immediately and checks activity twice. For a supervised release with writers **already drained**, use `phase5-backup.cjs offline-capture` under the existing operator hold. This latter command does not manage service state and ignores residual sessions. It still requires both ports offline, no other database clients, sufficient space and a stable capture. The operator must resume and check the service even after failure. Existing `backup.cjs create` is a legacy path without the new release supplement.

## Contents and independent copies

Each new set has a fresh random key in `private/recovery-keys/<id>.key`. The existing exporter uses an exported PostgreSQL snapshot, a custom logical dump, private and pending bucket bytes with metadata, and published files. SHA-256 records cover each file and the ordered archive projection. Every table, migration, sequence and publication state is rechecked. The new authenticated manifest binds the ID, dump and encrypted release supplement with role flags, app grants, build identification, configuration digests and both fonts and licences. A completed directory appears under `private/backups` only after verification. Ignore `.pending` folders and unmatched keys. Keep them for manual investigation. Older verified sets remain readable and report zero embedded fonts. Use their matching source checkout.

For an approved independent copy, provision an access-restricted directory on a different mounted device. Place an operator-generated random marker file `.school-backup-device` in that directory. Add a `destination` object to the private policy with `approved` set to true, `directory` set to the absolute path and `markerSha256` set to the lowercase SHA-256 of that marker. The copy refuses the same filesystem, a changed marker and insufficient capacity. A distinct filesystem does not establish physical independence. Confirm the hardware separately. Only authenticated ciphertext and the verification receipt are copied. A fresh read with the local key verifies the new location. An interrupted copy is never promoted. If the device was unavailable, reconnect it and run the following command for every missed ID.

```powershell
& $node .school-local/v3-run/phase5-backup.cjs copy $snapshotId
```

Store the matching recovery key through a separate protected channel accessible to two approved custodians. Rehearse retrieval without using the original laptop. Keep three copies on two storage types with one off-device. Targets are daily capture, at most 24 hours of lost work, four hours to recover, seven daily, four weekly and three monthly sets subject to capacity and school policy. Sample monthly and rehearse the full restore quarterly. There is no automatic deletion or key rotation.

## Windows recovery rehearsal

```powershell
& $node .school-local/v3-run/phase5-recover.cjs verify $snapshotId
& $node .school-local/v3-run/phase5-recover.cjs init $snapshotId
& $node .school-local/v3-run/phase5-recover.cjs start
& $node .school-local/v3-run/phase5-recover.cjs health
& $node .school-local/v3-run/phase5-recover.cjs status
```

The Windows adapter expects the isolated candidate build `qa51-ship-site`. The restore independently verifies all encrypted files before starting PostgreSQL and SeaweedFS. It pins the local Docker endpoint, checks the fixed project, loopback ports, tmpfs and empty target, generates fresh credentials, restores as the migration owner and verifies row hashes and sequence values. It tests current and default web grants, compares recorded role flags and table grants when present, and confirms anonymous bucket denial. The proof in `private/phase5-recovery/restored.json` measures data recovery through the final integrity check. Time the additional app rebuild, sign-in, first edit and handover separately. No receipt establishes off-device recovery by itself.

Use only the drill address http://127.0.0.1:3467/. Confirm 21 source pages, 25 galleries, 657 ordered slides, 539 source images, 26 inline placements, 23 backgrounds, three widgets and the matching derivative files. Check the historical video references against the source audit without fetching missing footage. Reconcile subsequent CMS edits, unpublished drafts, navigation, translations, dates, versions, pending files and withdrawn content. Compare signed-out, Teacher and Owner visibility. Save a disposable draft, verify it after reload and test publication only in this drill.

Stop the drill app with `phase5-recover.cjs stop`. After evidence and edits are accounted for, `phase5-recover.cjs end` removes only the designated disposable Compose project, **discarding its tmpfs contents**. Keep the archived recovery directory and evidence. The adapter refuses to reuse a populated directory. For another run use the standalone procedure with a fresh private state root after confirming the prior drill has ended. Never overwrite any existing site or recovery folder.

## Second Windows rehearsal after release

Use the explicit rollout profile for a new verified set containing the encrypted release supplement. End the first rehearsal beforehand. Both drills use the same isolated ports and project. The rollout profile has a separate, single-use `private/phase5-recovery-rollout` directory and new credentials. The helpers reject a legacy snapshot before initiating the rollout rehearsal and verify a unique run label before ending any project.

```powershell
& $node .school-local/v3-run/phase5-recover.cjs rollout verify $newId
& $node .school-local/v3-run/phase5-recover.cjs rollout init $newId
& $node .school-local/v3-run/phase5-recover.cjs rollout start
& $node .school-local/v3-run/phase5-recover.cjs rollout health
& $node .school-local/v3-run/phase5-recover.cjs rollout status
```

This profile reads the installed `v3/web` build after activation. Its database, object store, archive, sessions and proxy credentials are separate. The Next.js build directory and its filesystem cache are shared. Do not change the build during the drill. Prefer read-only checks of this profile. Do publication and mutation exercises with the independent candidate or a clean checkout to avoid sharing caches. Keep the operator hold and confirm restored content and access before accepting the build. After completion and evidence review, end only this instance with `phase5-recover.cjs rollout end`. The earlier proof and files remain intact.

See [the Linux transfer rehearsal](PORTABILITY.md) for rebuild, independent verification and rollback.
