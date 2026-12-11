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

The foundation homepage is served at http://127.0.0.1:3300. It builds without a database or school media.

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
