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

Keep the Windows account signed in and Docker Desktop available. Open the [visitor site](http://127.0.0.1:3433/) or [staff dashboard](http://127.0.0.1:3433/staff/family) only on this computer. The managed profile rejects direct app requests on 3434 and requests with another browser origin. A one-launch credential travels through Caddy to the app. It stays in memory. Treat access to the Windows account as privileged.

Use PowerShell from the school working directory and the protected operator kit. Set these two variables once in the current shell.

```powershell
$node = '.cache/toolchain/node_modules/node/bin/node.exe'
$ops = '.school-local/v3-run/phase5-ops.cjs'
& $node $ops status
& $node $ops diagnose
```

| Task | Command | What to expect |
| --- | --- | --- |
| Start | `& $node $ops start` | Checks the two existing containers, readiness and school page. A successful start clears a manual stop. |
| Stop | `& $node $ops stop` | Stops the app and proxy. A persistent hold prevents automatic restarts. Docker data stays attached. |
| Restart | `& $node $ops restart` | Check for active edits first. The controller checks data readiness before draining the app. |
| Status | `& $node $ops status` | Displays failed checks, the last verified backup time in UTC, free space and startup status. |
| Diagnose | `& $node $ops diagnose` | Prints the build, listeners, component checks, backup state and recent watchdog failures. A failed readiness check returns exit code 1. |
| Verify automatic startup | `& $node $ops schedule-status` | Shows sign-in, interval, last result and next scheduled time for this user. |

The older raw service and data wrappers bypass these controls. Reserve them for a supervised release procedure under an explicit maintenance hold. To stop the Docker services for planned maintenance, first stop the school site using the managed command. Never delete data volumes to repair a startup problem.

### One-time setup and reversal

After the release and backup have been tested, run `& $node $ops plan` to validate the proposed task in memory. Run `& $node $ops install` to register it for the current user. Confirm `schedule-status` shows enabled, hidden, limited, sign-in and a five-minute interval. Repeating install leaves the matching task intact. A task with another identity or command is refused. `& $node $ops uninstall` removes only this registration. It leaves the current service running and preserves the manual stop state, backups and data.

The task runs a hidden Windows Script Host launcher after sign-in and every five minutes in this user session. It checks existing school containers through the local Docker Desktop Linux engine. It can start stopped containers by verified ID. It will never create replacements, change the Docker daemon, restart another project or start Docker Desktop. Delayed dependencies trigger bounded retries and another check at the next interval. A stopped container can be started once per check. A container that repeatedly exits may be retried at each five-minute interval. Use the managed stop command and inspect the school container before another start if it continues to fail. A missing, paused or changed container needs operator review. The supervisor monitors the app and Caddy separately. Publication scheduling stays off.

A watch pass also invokes the approved backup policy after a healthy result. With no approved quiet window the backup is deferred. Treat a manual `watch` as a real scheduled operation. Confirm an actual sign-in and a missed check in an agreed window before claiming recovery after reboot. The task provides no service before a user signs in.

### Interpreting problems

- If Docker is unavailable, check Docker Desktop for this account, then rerun status. If the project configuration has changed, compare the pinned images, private volume names and local ports with `compose.yaml` before approving repairs.
- If archive, database or bucket checks fail, preserve all data. Check approved projections and derivatives, migrations, role grants, authenticated bucket access and anonymous denial. Some earlier storage containers lack a Docker healthcheck. The controller always runs the authenticated checks.
- If direct access or foreign-origin protection fails, check for an older unmanaged supervisor. In a quiet window use the managed restart and check diagnostics again. Never expose the school to a LAN to troubleshoot.
- Disk usage at 90% or above needs review. Verify backup destination capacity before copying. Keep approved backups, recordings and rollback builds.
- If the last automatic check is over 15 minutes old, inspect `schedule-status` and `phase5-backup.cjs status`. Confirm the export or copy has ended and the destination is responsive before retrying. Never interrupt a running backup or clear its maintenance hold to silence a warning. The task ignores overlapping runs and has no forced timeout during recovery.
- The protected `service-events.log` records supervisor phases. `watchdog.log` records periodic readiness results. Each rotates at 256 KiB with one prior copy. The reported percentage covers watchdog samples retained for the last 24 hours. It does not measure all browser requests. Check the backup status separately.

### Supervisor evidence and recovery

The supervisor distinguishes four observations. All remain private to the operator. It adds no web endpoint, listening port or browser credential.

| Observation | Evidence | Response |
| --- | --- | --- |
| Startup | The preloaded Node process confirms its own loopback listener over IPC within 60 seconds. | Wait for the owned listener before exposing it through Caddy. |
| Liveness | Next answers a sequenced IPC ping within three seconds. Caddy independently rejects an invalid Host with 421 within 2.5 seconds. | Retry two missed probes. Three consecutive misses replace the affected child. A real exit starts recovery immediately. Unexpected Host acceptance closes the route immediately. |
| Readiness | Check the protected profile, published archive, database role and schema, and authenticated and anonymous storage access. | Remove the visitor route on failure. A guarded app may retain its connection pool during a known transport outage. On policy, unknown or unguarded failures, close both children. Recheck with delays capped at 15 seconds. |
| Availability | GET the homepage through Caddy, requiring HTTP 200 and the school name and logo marker within 12 seconds. | Record degradation until readback recovers. Even repeated slow or failed pages alone never trigger a restart. |

The ordinary interval is 15 seconds after each completed pass. During app recovery Caddy is closed until the new listener is confirmed. During proxy recovery the app stays up. Each component has its own retry delays of 1, 4 and 16 seconds. The fourth incident without two minutes of observed health puts the supervisor on hold and closes both listeners. The watchdog sees that supervisor and cannot start a second one. Check the recorded reason, correct the fault, check for maintenance and active edits, then use the managed restart. Never remove a maintenance hold to clear a fault.

Review `diagnose` and the protected `service-health.log` alongside `service-events.log`. Each sample has a UTC timestamp followed by JSON. Logs rotate at 256 KiB with one prior copy. Save relevant samples privately before long tests overwrite them. Timestamps can be correlated with browser failures without recording request identifiers. An intentional stop is recorded separately. Health samples include the following measurements when available.

- Host CPU percentage between samples, available RAM and state-volume space in MiB. A first sample has no CPU baseline.
- App RSS and CPU usage relative to one logical core, which can exceed 100% with multiple threads. Event-loop p99 and maximum reflect a 50 ms sampling interval, including its normal baseline.
- Request counts, 5xx responses, aborted responses, responses taking at least two seconds and longest duration. School media has its own counts. These cover completed or closed responses since the previous child sample, including synthetic requests. A lost heartbeat can leave a gap.
- Startup, heartbeat, dependency, proxy and homepage durations in milliseconds. Database and bucket timings cover each entire validation stage on the last attempt, including connection time. A custom rehearsal callback reports its combined duration. No SQL, query parameters, headers, filenames, bodies or exception text are stored.
- Incident component, reason, exit status where available, recovery counters and backoff. An availability timeout has status 0. A separate timeout flag distinguishes a deadline from a connection failure.

If CPU stays high or memory is low, suspend competing recordings and load tests first. Review the backup and recovery space reserve before preparing large copies. An IPC reply only confirms the app event loop and listener. An available home page alone cannot establish that saving, uploads or permissions work. Verify those workflows separately before resuming staff editing.

For a Linux supervisor profile supply an absolute native Caddy path as `proxy` and its independently verified SHA-256 as `proxyDigest`. Use a private `runtime` directory for the control socket if different from the protected state path `src`. Keep the socket path short and use a service-owned runtime directory cleared on shutdown. Windows retains its pinned executable digest. The standalone Linux recovery launcher continues to use its own listening handshake.

## Maintenance and recovery

Use `& $node .school-local/v3-run/phase5-backup.cjs status` to check the latest receipt and policy. In an agreed quiet period, use `capture` in place of `status` to request a matched export and `verify <snapshot-ID>` to authenticate it. The backup routine rechecks eligibility under the operator lock, drains the app and proxy, verifies both ports are free and resumes after the attempt. An interrupted maintenance operation or failed resume leaves a durable pause for investigation. After a confirmed drain, a failed backup resume requests a second stop and checks that both listeners closed. The pause itself only prevents automatic starts. An interrupted operation still needs an offline check. After a failed resume, check both listeners with `diagnose` and confirm the supervisor state before another offline operation. Keep the pause in place until the release operator confirms the intended build and data are present. A same-drive copy cannot prove recovery after loss of the laptop.

A release operator may use `& $node $ops maintenance-begin` to hold automatic recovery before the separate supervised release procedure. This hold alone leaves the site running. Confirm all writers are quiet and both listeners are stopped before an offline capture or build switch. Preserve the previous build and all subsequent edits. Use `& $node $ops maintenance-end` only once the operation is complete and the intended release and data are in place. This starts or verifies the site before clearing the hold. Check `diagnose`, roles, drafts and private media. For rollback after a schema change, restore into an empty target and reconcile hashes, permissions and later work before any switch.

## Reproducing the host profile

Use PowerShell 7 on Windows x64, an approved Docker installation, the pinned Node version and dependencies installed from the school lockfile. Use a dedicated protected state folder outside the repository and web root. Restrict access to the operator and required system administrators.

* Provision Docker with the exact image digests in `compose.yaml`. In a dedicated operator process supply `SCHOOL_V3_PG_PASSWORD`, `SCHOOL_V3_S3_ID` and `SCHOOL_V3_S3_KEY` from protected storage. Use `docker compose -p vasu-school-v3 -f ops/laptop/compose.yaml up -d --wait`. Keep the published ports and a non-overlapping private Docker subnet. Do not print resolved Compose configuration or pass credentials on command lines.
* Restore the approved logical dump, object sets, artwork and archive using the protected transfer kit. Verify table contents, sequence positions, object bytes and file hashes against the same manifest. The Compose file provisions empty data services only. Require an administrator to restore database ownership to `school_migrate`, grant table DML and sequence usage to `school_web`, and set equivalent defaults for new tables. The web login must have no schema creation privilege.
* Use a clean app process with only the school's runtime settings. Set `SCHOOL_V3_STATE` to the protected absolute path. Set `SCHOOL_V3_FAMILY`, `SCHOOL_CMS_ENABLED` and `NEXT_PUBLIC_SCHOOL_ARTWORK` to true. Set `SCHOOL_CMS_LOCAL_OWNER_SETUP`, `SCHOOL_CMS_SCHEMA_PUSH`, `SCHOOL_DIRECT_UPLOADS` and `SCHOOL_PUBLICATION_SCHEDULING` to false. Configure the exact public loopback origin, database URL for the web login, private storage credentials, published archive and artwork paths, approved annex digest, Payload secret and independent maintenance secret. Use consistent public flags for both build and start. Keep administrator and migration secrets out of the app process.
* Run `./ops/laptop/Get-Caddy.ps1 -State $env:SCHOOL_V3_STATE`. It verifies the official [Caddy Windows release](https://github.com/caddyserver/caddy/releases/tag/v2.11.9) before extracting the executable. The release archive includes the Apache 2.0 licence. The supervisor checks the executable hash again at launch.
* Use `node ops/laptop/operator.cjs health` and `node ops/laptop/operator.cjs start` in the protected app environment with the pinned Node executable. The standalone entry is for unmanaged rehearsals only. It lacks the managed hold and per-launch app guard. Avoid parallel users of the same ports or shared credentials across environments.

Production readiness still requires a clean restore from the newer release, real device and role acceptance, storage and power checks on the chosen hardware, recovery outside this laptop, and explicit school approval for any remote access.
