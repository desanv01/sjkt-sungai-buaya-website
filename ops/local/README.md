# Run the school website locally

Run from the school checkout with Node 24.24.0 and npm 11.19.0. On Windows, the helper selects a school-local installation of those versions.

```powershell
. ./ops/local/Use-SchoolNode.ps1
npm --prefix web ci --cache .cache/npm
npm --prefix web run lint
npm --prefix web run typecheck
npm --prefix web run build
npm --prefix web run start -- --port 3300
```

The public portal is served at http://127.0.0.1:3300. The same build runs with a synthetic homepage when the approved homepage projection is absent.

## Mount the published school content

Set the server environment variable SCHOOL_PUBLISHED_ARCHIVE_DIR to the absolute path of the approved projection directory before starting the application. The default local directory is .school-local/migration next to web. Keep the projection directory out of Git and outside web/public.

Mount these files together.

| Path | Contents |
| --- | --- |
| published-site.json | Existing version 1 archive projection with pages and the derivative allowlist |
| published-home.json | Version 1 homepage projection with top-level version, motto and home fields |
| derivatives/ | Approved WebP derivatives referenced by the archive and homepage |

The homepage home object uses the same PublicHomeData fields as the canonical public renderer. Include locale, schoolName, banner, greeting, seasonalGreeting, notices, shortcuts, activity and navigation. Localized text has a Malay ms value and an optional Tamil ta value. The motto is the approved Tamil footer text. Navigation is an ordered tree of id, label, optional same-site href and children. The activity contains its same-site href, ISO date, title, description and ordered photos.

Use each asset's approved derivative URL from the archive projection for banner and photos. Use /school-media/archive/<sha256>.webp with matching positive width, height and accessible alt text. The derivative filename must appear in the archive's media allowlist and be present in derivatives/. A local installation can also use an approved image already served at /school-media/<filename> from the ignored web/public/school-media mount. Use archive derivatives for deployments that mount only the projection directory.

Export the approved homepage and navigation values from the school's canonical editorial or migration sources into the companion JSON. Resolve each selected source photo to a matching verified derivative in the existing archive export. The school-local exporter can use the source checksum to find that source's entry in image-cache-v1 and select its largest approved derivative. Keep source manifests, temporary caches and the resulting homepage JSON in the school's private storage. Publish the JSON by replacing the file atomically.

The application reads the projection on the server as requests arrive. It never needs the projection during the build. An absent homepage file leaves the synthetic fallback available. An invalid mounted home fails the request so a broken export is visible.

## Provision local services

With a running Docker daemon and Compose v2, the following provisions loopback-bound PostgreSQL and S3-compatible object storage for the school app.

```powershell
./ops/local/Initialize-Cms.ps1
docker compose --env-file web/.env.local -f ops/local/compose.yaml up -d --wait
```

The initializer creates new local credentials and preserves an existing env file. For concurrent work, use `-Isolated` and distinct ports, Compose project names and `SCHOOL_LOCAL_SUBNET` values. These services are for synthetic development data. For hosted use, provision a private bucket and use Payload migrations for database changes.

```powershell
docker compose --env-file web/.env.local -f ops/local/compose.yaml stop
```
