# Private release storage

Use separate private buckets for preview and production. Keep staff originals in a different bucket. Block public ACLs and listing, remove public endpoints and alternate domains, and verify that the storage provider supports conditional writes. Record this review with the release owner. The runtime gets read-only access to the publication prefix. Staging uses separate, short-lived credentials with read and conditional write permissions.

## Validate the approved mount

Run from the school checkout using its pinned Node version and installed web dependencies. Set SCHOOL_PUBLISHED_ARCHIVE_DIR, SCHOOL_PUBLISHED_ARTWORK_FILE and the independently recorded SCHOOL_RELEASE_APPROVED_ANNEX_SHA256. The command checks the approved mount, derivative membership, sizes and SHA-256 values before any bucket writes.

```sh
node --import ./web/node_modules/tsx/dist/loader.mjs ops/release/stage-archive.mjs
```

## Stage one environment

Set SCHOOL_ARCHIVE_STORAGE=s3 and the SCHOOL_ARCHIVE_ settings ENDPOINT, REGION, BUCKET, ACCESS_KEY_ID and SECRET_ACCESS_KEY. Supply SCHOOL_ARCHIVE_CONFIRM_BUCKET and, for a remote bucket, SCHOOL_PRIVATE_POLICY_REVIEWED_BUCKET only after confirming the destination and storage policy. Both must match the chosen bucket. Use HTTPS for remote storage.

Run the validation command with --upload. It checks anonymous list access and reads of synthetic objects under each prefix before sending school files. These probes supplement the separate policy review. It writes immutable keys, verifies existing bytes on replay and prints the three release pins only after all reads succeed.

## Activate or roll back

Give the server the read-only settings above, SCHOOL_CMS_ENABLED=true, and the verified SCHOOL_ARCHIVE_PUBLISHED_SITE_SHA256, SCHOOL_ARCHIVE_PUBLISHED_HOME_SHA256 and SCHOOL_ARCHIVE_BOUND_PUBLIC_PROJECTION_SHA256 values as one release. Disable the development teacher bypass. Never expose these settings through public frontend variables. Keep staging credentials out of runtime and CI.

The application consults the current CMS publication state before serving a derivative and verifies its content hash. A missing or invalid remote object stops the read. Rehearse anonymous and staff access, withdrawal and restoration in the protected preview. Record the tested revision and three previous pins. For rollback, restore the previous compatible app and pins together, verify CMS schema compatibility and repeat the access checks before switching traffic.
