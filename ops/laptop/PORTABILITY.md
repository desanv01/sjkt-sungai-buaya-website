# Dedicated Linux laptop rehearsal

This is a disposable rehearsal. No command here switches a route, deploys an app to another machine, enables an external service or migrates the live database in place. Use the [backup runbook](RECOVERY.md) first. Confirm the school revision, matching encrypted snapshot, its separately held key and the approved release annex digest. Record the source release inventory privately.

## Machine and path mapping

| Component | Source | Clean rehearsal |
| --- | --- | --- |
| School code | Approved school revision and lockfile | Clean checkout at `/srv/school-drill/release` |
| Node and npm | 24.24.0 and 11.19.0 | Install verified native Linux versions for the target CPU |
| Next, Payload, React, Sharp | Locked in `web/package-lock.json` | Fresh `npm ci` on the target |
| Caddy | Windows 2.11.9 | Verified native 2.11.9 binary and Linux digest |
| PostgreSQL and SeaweedFS | PostgreSQL 17.12 and SeaweedFS 4.57 | Exact digests in `ops/laptop/compose.yaml` preloaded into the local Docker engine |
| Protected state | Windows operator directory | New mode 0700 directory per drill, e.g. `/srv/school-drill/private` |
| Encrypted set | `backups/<snapshot-id>` | Read-only approved device directory with the same ID |
| Key | `recovery-keys/<snapshot-id>.key` | Separately supplied to the authorised operator in `/run/school-drill/keys` |
| Data | Published archive, artwork, files and database | `phase5-recovery/content` and two temporary in-memory Docker mounts |
| Listeners | Live ports 3433, 3434, 35466, 38366 | Loopback 3467, 3468, 35468, 38368. Project `vasu-school-phase5-restore`, subnet `10.252.226.32/28` |

Do not transfer Windows binaries, `.next`, `node_modules`, live database directories, Docker volumes, environment files or original account secrets. Use a dedicated unprivileged operator, restricted state and keys, sufficient RAM for the two temporary mounts (512 and 384 MiB) plus build and app overhead. Check disk usage, backup reserve and build space before starting. Require an available local Linux Docker socket and Compose plugin. Resolve any port, subnet, image architecture or capacity conflict before proceeding. The script will not pull images during recovery.

## Rebuild and validate

From the new checkout, copy `ops/laptop/recovery.env.example` **outside** the checkout to the protected path in the commands below. Fill the absolute paths, release annex digest and independently verified native Caddy digest. The recovery launcher rejects any `.env` or `.env.*` file under `web`, including an example. Keep the repository’s root example unchanged. Use a clean environment and no inherited credentials. Set `SNAPSHOT` to the chosen ID.

```sh
umask 077
node --version
npm --version
npm --prefix web ci
node --test ops/laptop/recovery.test.cjs
PROFILE=/srv/school-drill/private/recovery.env
node --env-file="$PROFILE" ops/laptop/recovery-target.cjs verify "$SNAPSHOT"
node --env-file="$PROFILE" ops/laptop/recovery-target.cjs init "$SNAPSHOT"
node --env-file="$PROFILE" ops/laptop/recovery-web.cjs build
node ops/laptop/backup.cjs inventory
```

Stop at any error. Verify creates no files. Init refuses an existing destination, a running drill or an occupied port. It generates new test credentials and verifies data before writing `restored.json`. The helper then builds with private local endpoints and a restricted environment. Check lockfile, migration index, image pins and font hashes against the approved source inventory. Fresh build IDs may differ. Review differences before running a new browser session.

Run the following under a background test service with a protected log and the checkout as working directory. Use a non-interactive process on the dedicated laptop. It stays attached to that service until stopped.

```sh
node --env-file="$PROFILE" ops/laptop/recovery-web.cjs serve
```

Test only http://127.0.0.1:3467/ from the target laptop. Confirm the guarded app rejects direct requests on 3468, anonymous bucket access returns 403 and both data listeners remain loopback-only. The launcher checks that the app bound its port and answered an authenticated request before starting Caddy. Keep SMTP, Google authentication, direct uploads, publication jobs, indexing and external effects disabled. Use the acceptance checklist in the backup runbook and record real recovery time including role login and saving a draft. A recovered test copy on the original disk cannot establish recovery after laptop loss.

## Finish or retry

Stop the rehearsal service cleanly. Preserve the private proof, any authorised changes and the reason for a failed attempt. When authorised to discard the **temporary drill data**, use the same test profile to end its project.

```sh
node --env-file="$PROFILE" ops/laptop/recovery-target.cjs end
```

The end command leaves the state directory intact. To retry, choose a distinct empty protected state root and generate a fresh profile pointing there. Confirm the previous project has ended. Do not delete stale holds, prior backups, keys or existing storage to force a retry. If the original rehearsal failed before Compose was started, inspect its state before issuing any shutdown command.

## Rollback and remaining evidence

1. Stop new writes under an operator hold. Preserve any edits since the last approved restore point in another verified capture. Keep the previous release, configuration and data available.
2. For a failed build with an unchanged, compatible schema, restore the recorded previous school build and matching configuration. Keep the current data. Resume only after readiness, sign-in, archive, media and draft checks.
3. For a migration, permission or storage mismatch, keep both datasets separate. Restore the previous compatible release and matching set into fresh storage. Reconcile newer edits, role changes, pending uploads and withheld material with the owner. Do not replay scheduled publishing or send real mail. Never point the live service at disposable tmpfs.
4. Only an approved cutover can switch the single writer. Until then the old laptop remains authoritative. Record the actual rollback time and post-recovery tests.

Unproven until observed on the intended machine are native CPU support, Docker capacity and persistent volumes, power recovery, sleep and startup, firewall and peer isolation, application performance, independent key retrieval, off-device recovery and final staff acceptance.
