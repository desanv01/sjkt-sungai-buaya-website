# Windows laptop rehearsal

This profile serves a private, on-device review. The operator must already have a verified school data restore, a production build, and the matching protected settings. The public repository contains no credentials, backups, pupil photographs or review accounts.

| Component | Loopback endpoint | Boundary |
| --- | --- | --- |
| Caddy 2.11.9 | 127.0.0.1:3433 | Only this exact Host is accepted. Admin API, automatic HTTPS and config persistence are off. |
| Next.js with Payload | 127.0.0.1:3434 | The service launches the pinned Windows Node 24.24.0 executable. Staff use port 3433. |
| PostgreSQL 17.12 | 127.0.0.1:35466 | Separate volume, database `school_v3`, roles `school_admin`, `school_migrate` and `school_web`. |
| SeaweedFS 4.57 | 127.0.0.1:38366 | Separate volume and credentials, private and pending buckets, server-mediated uploads. |

The older review at 3422 is independent. Keep both storage services and all app listeners on loopback. Review accounts and the laptop's private files must stay off hosted systems. Other processes on this computer can contact loopback ports directly. Do not extend this HTTP configuration to a LAN, tunnel or remote device.

## Existing review laptop

Run from the school's working directory. The following wrappers belong to the private operator kit. They use the school-only Node toolchain and a private state directory outside the web tree. The Docker engine must already be running.

```powershell
node .school-local/v3-run/data.cjs status
node .school-local/v3-run/data.cjs up
node .school-local/v3-run/service.cjs health
node .school-local/v3-run/service.cjs start
node .school-local/v3-run/service.cjs status
```

Use `data.cjs up` when services are absent or stopped. Changing Compose configuration may recreate the containers on existing volumes. Do that only in a maintenance window. Confirm the school origin opens on this computer at http://127.0.0.1:3433/ and check a permitted staff action after sign-in.

To restart the proxy and app in one command, run `node .school-local/v3-run/service.cjs restart`. The database and storage remain attached. To end a session, run `node .school-local/v3-run/service.cjs stop`. Stop the data services separately with `node .school-local/v3-run/data.cjs stop` if needed. Never use volume deletion as a repair.

The supervisor checks the archive projections, artwork, derivative directory, registered migrations, restricted app login, base page count, edition schema, authenticated bucket access and anonymous listing denial. It checks the home response through both listeners, restarts a failed child and backs off after repeated faults. On a dependency failure it stops the app and the proxy returns a generic maintenance error. Status changes are recorded in the private `service-events.log`. Check `health` for data readiness separately from `status` for the web process.

Restart policies cover failed containers while Docker runs. The supervisor itself is a detached user process. No task, service, login hook or power policy is installed. After logout, reboot, a supervisor crash or Docker shutdown, have an authorised operator inspect the services and relaunch as needed. The browser, application and database may need more time to recover than the synthetic fixture.

## Maintenance and recovery

1. Finish staff edits and stop editorial writes. Stop the supervised app. Keep scheduling, direct uploads, bootstrap and schema push disabled.
2. Run `node .school-local/v3-run/backup.cjs create` with data services available. The tool refuses capture while either app port is active. Retain the returned snapshot ID and verification receipt. A directory without a receipt is incomplete.
3. Check the same set with `node .school-local/v3-run/backup.cjs verify <snapshot-ID>`. This authenticates the encrypted manifest, PostgreSQL custom dump and file contents. The original V2 baseline uses the ID `baseline`. The protected operator kit has a separate key per set. This rehearsal keeps keys on the same device, which leaves loss of the laptop unresolved. Before operational use, assign two recovery custodians and test an approved encrypted off-device copy with separately held keys.
4. For an approved release update only, record the Git revision and lockfile. Use `node .school-local/v3-run/runtime.cjs migrate` with the separate migration login, then `node .school-local/v3-run/runtime.cjs build`. A failed migration, missing build or failed health check blocks startup. Keep the previous build and backup together until sign-off.
5. Start the supervised app. Verify the homepage, roles, current drafts, private media, one upload and publication on the private copy. For rollback after a schema change, preserve subsequent edits, restore into an empty target, reconcile hashes and roles, and obtain operator approval before switching any route. Never overwrite an existing database or published archive to test recovery.

## Reproducing the host profile

Use PowerShell 7 on Windows x64, an approved Docker installation, the pinned Node version and dependencies installed from the school lockfile. Use a dedicated protected state folder outside the repository and web root. Restrict access to the operator and required system administrators.

* Provision Docker with the exact image digests in `compose.yaml`. In a dedicated operator process supply `SCHOOL_V3_PG_PASSWORD`, `SCHOOL_V3_S3_ID` and `SCHOOL_V3_S3_KEY` from protected storage. Use `docker compose -p vasu-school-v3 -f ops/laptop/compose.yaml up -d --wait`. Keep the published ports and a non-overlapping private Docker subnet. Do not print resolved Compose configuration or pass credentials on command lines.
* Restore the approved logical dump, object sets, artwork and archive using the protected transfer kit. Verify table contents, sequence positions, object bytes and file hashes against the same manifest. The Compose file provisions empty data services only. Require an administrator to restore database ownership to `school_migrate`, grant table DML and sequence usage to `school_web`, and set equivalent defaults for new tables. The web login must have no schema creation privilege.
* Use a clean app process with only the school's runtime settings. Set `SCHOOL_V3_STATE` to the protected absolute path. Set `SCHOOL_V3_FAMILY`, `SCHOOL_CMS_ENABLED` and `NEXT_PUBLIC_SCHOOL_ARTWORK` to true. Set `SCHOOL_CMS_LOCAL_OWNER_SETUP`, `SCHOOL_CMS_SCHEMA_PUSH`, `SCHOOL_DIRECT_UPLOADS` and `SCHOOL_PUBLICATION_SCHEDULING` to false. Configure the exact public loopback origin, database URL for the web login, private storage credentials, published archive and artwork paths, approved annex digest, Payload secret and independent maintenance secret. Use consistent public flags for both build and start. Keep administrator and migration secrets out of the app process.
* Run `./ops/laptop/Get-Caddy.ps1 -State $env:SCHOOL_V3_STATE`. It verifies the official [Caddy Windows release](https://github.com/caddyserver/caddy/releases/tag/v2.11.9) before extracting the executable. The release archive includes the Apache 2.0 licence. The supervisor checks the executable hash again at launch.
* Use `node ops/laptop/operator.cjs health` and `node ops/laptop/operator.cjs start` in the protected app environment with the pinned Node executable. The standalone entry accepts the same status, stop and restart commands as the private service wrapper. Avoid parallel users of the same ports or shared credentials across environments.

Production readiness still requires a clean restore from the newer release, real device and role acceptance, storage and power checks on the chosen hardware, recovery outside this laptop, and explicit school approval for any remote access.
