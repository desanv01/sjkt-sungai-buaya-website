# Real-school release preflight

Use this gate on the approved candidate before any public traffic, DNS change, or release promotion. Run it from the school checkout with Node 24 and the same restored public mount and app build the pilot uses. Each command exits nonzero on a blocked release and emits a redacted reason. Wire that exit status into the provider's promotion gate once the school chooses hosting. Synthetic CI and loopback staging keep their existing commands.

## Verify the mounted public release

1. Restore the reviewed archive and curated annex into a fresh release slot. Keep the previous mount and the matched application build for rollback. Mount the candidate's public projection read-only and independently record the reviewed annex manifest SHA-256 at approval time. [Curated annex recovery](CURATED-CONTENT.md)
2. Use the exact candidate values for 'SCHOOL_PUBLISHED_ARCHIVE_DIR' and 'SCHOOL_PUBLISHED_ARTWORK_FILE'. Set the artwork path even if the annex has no artwork companion. Supply the independently recorded digest in 'SCHOOL_RELEASE_APPROVED_ANNEX_SHA256' from the school's release approval. Use absolute paths. A digest calculated from the candidate under test cannot establish approval.
3. Run the mount gate before starting the pilot. It verifies the pinned annex, homepage, canonical page inventory, the banner and activity photo placements in annex order, all derivative lengths and SHA-256 values, and any companion files. The mount gate is the local recovery check.

```powershell
$env:SCHOOL_PUBLISHED_ARCHIVE_DIR = (Resolve-Path '<restored-release>/archive').Path
$env:SCHOOL_PUBLISHED_ARTWORK_FILE = Join-Path (Split-Path -Parent $env:SCHOOL_PUBLISHED_ARCHIVE_DIR) 'artwork/bound-public-projection.json'
$env:SCHOOL_RELEASE_APPROVED_ANNEX_SHA256 = '<digest from the independent school approval record>'
node ops/release/production-preflight.mjs mount
```

## Verify the running protected pilot

Start the approved app on the school-controlled HTTPS preview with the mount values above, public indexing disabled, and production CMS settings. Exclude the legacy 'public/school-media' folder from the deployed app. The Next route serves approved public derivatives from the mount and enforces the media allowlist. Verify the database schema and separately scoped private storage using the existing release and recovery procedures.

Set these additional server-side values for the checker. Obtain the fixture identifiers from a successful staff read of the known synthetic, unpublished draft and its private upload already prepared in the pilot. The checker sends no staff session and performs only GET requests.

| Variable | Value |
| --- | --- |
| 'SCHOOL_RELEASE_APP_DIR' | Absolute app directory for the actual running Next webpack build, containing '.next/BUILD_ID' and its static build marker |
| 'SCHOOL_RELEASE_PILOT_ORIGIN' | Exact non-loopback protected HTTPS origin serving the candidate |
| 'SCHOOL_RELEASE_DRAFT_PROBE_ID' | Known synthetic unpublished homepage draft ID |
| 'SCHOOL_RELEASE_PRIVATE_MEDIA_PROBE_ID' | Known synthetic private media record ID for the draft |
| 'SCHOOL_RELEASE_PRIVATE_FILE_PROBE_PATH' | Exact relative Payload file path from that private media record, including the generated query when present |
| 'SCHOOL_RELEASE_PREVIEW_BASIC' | Required gateway Basic authorization header, supplied by the operator's secret manager |

The hosted check supports an HTTP Basic gateway on the actual HTTPS preview origin. It first sends requests without cookies or authorization and requires a 401 Basic challenge for the homepage, activity archive, a mounted image and the staff entry. It then uses the approved gateway credential on the same origin and checks the expected app and content without a CMS staff session. An alternate gateway needs its own separate verification of the same protected origin from signed-out and approved sessions. An internal endpoint behind the gate cannot stand in for that proof. Keep either gate's credentials in the secret manager. The checker omits target URLs, credential values, response bodies and account records from its output. Redirects are checked without following them. The loopback editor on port 3374 stays in local mode.

```powershell
node ops/release/production-preflight.mjs pilot
```

The pilot check verifies the actual build marker bytes, Malay and Tamil homepage copy and the approved WebPs in order, a mounted activity paragraph, the expected rendered archive identifier on each of the 21 canonical routes, and the homepage alias. It also checks the unlisted asset, disabled first-owner route, anonymous staff redirects and the known draft and private media paths. Record the result with the candidate build and approval digest. Only a passing 'pilot-verified' result satisfies this content and access gate. Follow the separate staff sign-in, provider protection, migration and rollback acceptance checks before approval.

```powershell
node --test ops/release/production-preflight.test.mjs
```
