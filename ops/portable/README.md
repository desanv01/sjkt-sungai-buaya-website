# Dedicated school server

Private rehearsal only. The approved source laptop stays authoritative until the school explicitly authorises a switch. This profile uses native Node and Caddy with persistent PostgreSQL and SeaweedFS volumes. It shares ports with the [disposable drill](../laptop/PORTABILITY.md). Run one at a time. Never point the web app or its backups at the drill.

## Build a source package

From the approved school Git checkout, confirm the reviewed commit and CI result. Use a fresh absolute output path whose parent already exists outside the repository. Run with Node 24.24.0. In a POSIX shell, set `RELEASE` and `OUT` to the approved full commit hash and output path.

```sh
umask 077
git status --short
node --test ops/portable/portable.test.cjs ops/laptop/recovery.test.cjs
node ops/portable/package.cjs pack "$OUT" "$RELEASE"
```

The command reads only approved paths from Git objects at HEAD. It checks the directory against a deterministic manifest of file lengths, SHA-256 hashes, package pins, image digests and revision. Uncommitted work, local secrets, recordings, .next, node_modules, database files and school photographs stay out. Review the commit for sensitive content before packaging. Keep the manifest digest, commit and the approved release annex digest in a separately authenticated record. A digest shipped only alongside the bundle cannot establish origin.

Transfer the resulting **directory**, preserving exact bytes. Transfer encrypted data and keys independently. Before running any transferred code, use a trusted copy of the verifier from the approved revision. With `OUT` pointing to the transferred folder, verify the digest obtained from the separate record.

```sh
node ops/portable/package.cjs verify "$OUT" "$MANIFEST_SHA256"
```

Verify before npm installation. The verifier rejects missing and extra files, changed bytes, unexpected directories and symbolic links. Retain an untouched verified bundle. Prepare a fresh working copy for each native build.

## School artwork

The crest and campus illustration are separate from the editable content archive. Follow the [encrypted artwork instructions](ARTWORK.md) when preparing the transfer and restore both files into the verified working copy before building. Keep the artwork key separate from the encrypted bundle. Verify the two image requests and rendered footer when testing the destination.

## Independent backup and keys

Follow the [capture and incident procedures](../laptop/RECOVERY.md) on the current authoritative server. The operator's existing private exporter remains necessary for capture. This package verifies, copies and restores those sets. It does not install a new capture scheduler. Before allowing durable edits on a successor, provision and separately demonstrate a compatible exporter, read-back verification and the agreed quiet window on that host.

1. Confirm the daily 02:00–05:00 Asia/Kuala_Lumpur policy, staff sign-out and successful idle capture. Retain the receipt, exact snapshot ID, matching release inventory and times privately. For a planned migration coordinate a final writer hold and export after all acknowledged saves. Keep that hold until the single writer is decided.
2. Keep the running data, a verified encrypted local copy, and another encrypted copy on an approved independent device. Follow the device marker and policy instructions in the capture guide. A different filesystem alone cannot establish physical independence. On the source, set `SCHOOL_V3_STATE` in a protected profile to the existing operator directory containing `phase5-backup-policy.json`, `backups` and `recovery-keys`. With the approved target mounted, run `node --env-file="$SOURCE_PROFILE" ops/portable/server.cjs copy "$SNAPSHOT"`. It verifies the encrypted release supplement, confirms a separate approved filesystem and marker, preserves 20 GiB headroom, copies only ciphertext and receipt, and authenticates the destination again. Never promote a partial directory.
3. Entrust the matching key separately to approved custodians. Do not put keys on the backup device or in a release. Preserve every key with its ID in protected custody. There is no automated pruning, replacement of existing sets, key rotation or volume deletion. Investigate failed copies and full devices without deleting recovery points. The proposed seven daily, four weekly and three monthly points require school approval and capacity review.
4. Rehearse from the independent copy with the original laptop unavailable. Use a read-only mount and a separately supplied key. Record actual device identity privately, key retrieval time, snapshot age, recovery duration, discrepancies and operator sign-off. A local successful restore leaves `offDevice` false. Sample monthly and run a full independent rehearsal quarterly. Targets are at most 24 hours of lost saved work in a disaster and four hours to recover, including staff checks. Planned migration permits no unexplained differences.

## Ubuntu Server LTS preflight

Use a dedicated approved machine and unprivileged `school` account with a private home, no interactive staff access and no permanent Docker group membership. Administrative access to the local Docker socket is powerful. Grant it only for the reviewed data unit and trusted operator steps. Disable other listeners and external publication. Record CPU architecture, RAM, storage health and available bytes, thermal behaviour, power-loss recovery, sleep settings, network isolation and sustained load. Verify time sync and startup without an interactive login. Reject a virtual or temporary filesystem for persistent state or Docker data.

- Install and independently verify native Node **24.24.0** at `/usr/bin/node`, npm **11.19.0**, native Caddy **2.11.9** at `/usr/local/bin/caddy`, Docker Engine with local Unix socket and Compose v2 with `--wait` support. Preload both platform-compatible image digests from the manifest. Restore will never pull images. Check that Docker data and its parent filesystems are mounted on persistent disks before Docker starts. If a separate disk is used, make Docker depend on its mount.
- Keep loopback 3467 (proxy), 3468 (guarded app), 35468 (database), 38368 (S3) and subnet 10.252.226.48/28 free. Confirm host firewall, Docker rules and peer isolation independently. Do not expose these ports or set up an external tunnel.
- Check available bytes on the build, state, backup, and Docker filesystems. Budget a full unpacked database, both buckets, the archive, Docker image and build caches, logs and retained rollback releases. Use the larger of measured source requirements and the tool's estimates, plus a 20 GiB reserve. The compressed dump estimate alone cannot predict final database size.
- Keep the verified working copy in `/srv/school/releases/<commit>`. Reserve `/srv/school/current` as an administrator-controlled link to that release. Create a **new**, mode 0700, school-owned `/srv/school/private` outside the release. Configure `/etc/school/server.env` from [server.env.example](server.env.example), root:school mode 0640. Supply the separately confirmed annex and Linux Caddy SHA-256 values. Use clean shell environments without inherited variables. Use a trusted account with narrowly controlled Docker access for the commands requiring Docker. Keep application code and dependencies read-only to the running service, allowing its build directory and private runtime logs to be written.
- Mount the approved device at `/mnt/school-backups`. Arrange protected temporary delivery of `/run/school-keys/<snapshot-id>.key` separately. Set `SNAPSHOT` to the approved ID. Both paths are required only during verify and init. Verify receipt ID and age independently before proceeding.

From the fresh working copy, execute as the school operator. Stop on any error. For Docker-dependent steps an administrator can supply temporary group access using a controlled service invocation that runs as `school`. Never run npm or application builds as root.

```sh
set -eu
umask 077
PROFILE=/etc/school/server.env
node --version
npm --version
/usr/local/bin/caddy version
docker compose version
docker info --format '{{.OSType}} {{.DockerRootDir}}'
df -h /srv/school /mnt/school-backups
node --env-file="$PROFILE" ops/portable/server.cjs verify "$SNAPSHOT"
npm --prefix web ci --no-audit --no-fund
node --env-file="$PROFILE" ops/portable/server.cjs init "$SNAPSHOT"
node --env-file="$PROFILE" ops/portable/server.cjs inspect
node --env-file="$PROFILE" ops/portable/server.cjs build
node ops/laptop/backup.cjs inventory
node --env-file="$PROFILE" ops/portable/server.cjs health
```

The verified set must include the encrypted release metadata, grants, role flags, fonts and licences. Its dependency, schema index, image and configuration pins must match the approved checkout. Text line endings may differ. A fresh Next.js build ID is expected. Compare the inventory to the source and record every difference. Preserve the private `dedicated/restored.json` receipt. Withdraw the temporary key and unmount the backup after verification.

### Storage and restart rules

`init` verifies the entire set before creating the dedicated project. It refuses an existing state directory, project, network, either volume name, occupied ports or incompatible release. It generates fresh credentials and creates only project `vasu-school-dedicated` with local named volumes `vasu-school-dedicated_postgres_data` and `vasu-school-dedicated_object_data`. Database and object restore require empty targets. The importer compares tables, rows, sequences, migrations, grants, roles, archive bytes and ordered placements, object metadata and both buckets. The restore receipt is written last.

`start` and `stop` address only the recorded existing containers after matching their IDs, run labels, image pins, mounts, private ports and volume ownership. They retain both volumes. Never run Compose down, prune, or another init against an occupied destination. A failed init is quarantined. Inspect it privately, preserve evidence and plan a fresh isolated destination. No CLI here deletes it.

## Startup and validation

An administrator can enable these units after confirming profile paths, private permissions, compatible native builds and recovery evidence. Check the administrator-controlled `current` link first. Only the data unit receives Docker group membership. The web supervisor reads the restricted application credentials and monitors child liveness, dependency readiness and the visitor page. The socket uses systemd's runtime directory. Logs remain under `private/dedicated/runtime`.

```sh
systemd-analyze verify ops/portable/school-data.service ops/portable/school-server.service
sudo install -m 0644 ops/portable/school-data.service ops/portable/school-server.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now school-server.service
systemctl is-active school-data.service school-server.service
node --env-file="$PROFILE" ops/portable/server.cjs status
node --env-file="$PROFILE" ops/portable/server.cjs health
curl -fsS -o /dev/null http://127.0.0.1:3467/
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3468/
```

Wait for supervisor readiness before status. Expect direct app access to return 403. Check that anonymous listing of either private bucket returns 403 and all listeners stay loopback-only. Review both service logs and reconcile the original 21 pages, 25 galleries, 657 placements, 502 distinct gallery photographs, 539 archive images, 26 inline and 23 background placements, three widgets, 2,022 archive files and six historical video references against the approved inventory. Account separately for later edits. Verify a real archive photograph, a draft and restricted attachments, Teacher submission, Publisher review, Owner access and anonymous denial. Test only authorised disposable edits. Prove a saved test draft and media hashes survive a full stop/start. For an approved restart rehearsal stop `school-server.service` first and then `school-data.service`. Start `school-server.service` and repeat status, health and inspect. Compare both container IDs, volume identities and data evidence before and after. A controlled reboot and power-recovery test on the destination require a separate maintenance window.

On Windows with Linux containers, use the same CLI and pinned Node with absolute protected Windows paths and verified Windows Caddy digest. Use one clean copy per build. After init and build, launch `run` under a hidden background process, check `status` and `health`, then `shutdown` before `stop`. Use `start` then `run` to resume. Only the operator should invoke these transitions. Windows rehearsal cannot establish unattended Linux startup.

## Rollback and evidence

Keep the old laptop, its verified last backup, unmodified release, configuration, and original data intact. Stop new writes and capture any acknowledged changes on the candidate before reverting. Record the current writer, timestamps, build IDs, migration list, checksums, permissions, draft, media, performance, failure and login results privately.

- If the target fails before cutover, stop its web unit, preserve its state, verify the source and lift the source hold only after reconciling any test or real writes.
- For a compatible build rollback, stop the web supervisor, keep the exact data containers, and have the administrator switch the single release link to the previous verified, independently built release with its matching configuration. Start the web supervisor and repeat the full health, role and content checks. On Windows use the prior release's CLI with the same private profile.
- For schema, access, storage or content mismatch, quarantine both copies. Recover the prior compatible code and authenticated backup onto a fresh empty host or isolated engine. Reconcile subsequent edits, withdrawals, attachments and permissions with the owner. Do not downgrade a populated database or run two writers. Record elapsed time and get owner approval before any route change.

## Ubuntu CI without school data

Use a clean Git checkout at the job's HEAD and Node 24.24.0. No key, snapshots, Docker daemon or service installation are required for the source and synthetic tests. Where the native Node path and Docker unit exist, also verify the units with the command above.

```sh
set -eu
node --test ops/portable/portable.test.cjs ops/laptop/recovery.test.cjs
OUT="$RUNNER_TEMP/school-source"
node ops/portable/package.cjs pack "$OUT" "$(git rev-parse HEAD)" > "$RUNNER_TEMP/pack.json"
DIGEST=$(node -p "require(process.argv[1]).sha256" "$RUNNER_TEMP/pack.json")
node ops/portable/package.cjs verify "$OUT" "$DIGEST"
node --test "$OUT/ops/portable/portable.test.cjs" "$OUT/ops/laptop/recovery.test.cjs"
```

A green CI run covers the source bundle and simulated checks. Dedicated hardware, independent storage and custodian key retrieval, overnight scheduling, reboot survival, physical isolation, migration acceptance and final operational recovery times require observed evidence.

## Verify the restored release

Run the rehearsal decision with independent receipts. Use the JSON output from the initial verification or a previous restore as the first argument. Supply the destination restore receipt and an operator record with the exact matching snapshot ID, database digest, release digest and restoration timestamp. The record must confirm actual observations for startup, staff access, visitor pages, photos, permissions, a single authoritative writer and rollback readiness. Set abandon to true to refuse migration even if everything else is ready. The [acceptance tests](acceptance.test.cjs) illustrate the format.

```sh
node ops/portable/acceptance.cjs retained.json restored.json checks.json
```

The decision applies to a private rehearsal only. A mismatch, absent proof or deliberate abandonment keeps the old site authoritative. Keep these files outside the checkout. Repeat verification after restarting the destination and again before a future writer switch.

## Publication and visits

Confirm the homepage publication timestamp against the latest published edition after restore. It is displayed in Malaysian local time. A draft, server restart or deployment must leave it unchanged. At launch the owner publishes the approved homepage, then checks that visitors see the new publication time. Never use a build date or an arbitrary launch date. The visitor footer shows a session total alone. Keep visit measurement in test mode until launch approval. Establish production counting with a separate start date, secret and production origin. Check the total in a signed-out window. Staff and preview sessions do not participate.
