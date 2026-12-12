# Editorial runtime and verification

The staff workspace opens at `/staff`. It uses scoped Payload sessions for saved drafts, review, publish, unpublish, restore, and the shared preview. The public route index distinguishes released content, durable withdrawals, and paths eligible for the mounted archive fallback. The preview exposes private uploads only through Payload's scoped file endpoint.

## Integration dependencies

- Public baseline [#12](https://github.com/desanv01/sjkt-sungai-buaya-website/pull/12) merged at `609ecd94739b6300262b0e909f7c239ba7eeb899`. The public renderer, synthetic default, mounted `published-home.json`, mounted `published-site.json`, and derivative storage contract are its inputs.
- Public transcript and alternative text support comes from #14 at `1038bd3d285b2f331b1ea3adc18fb9b96af1ff00`. Search uses only the effective archive and exact placement/image pairs.
- The synthetic migration rehearsal from #13 at `52ba0109d4222d0f344d8926ff0b5994824db662` runs as part of the required production check.
- The curated recovery verification from #16 at `70d72dc8f259b0487aee2e6c987f5e1dbd172c25` stays in the required production workflow.
- The ordered database migrations are `20261211_065909_school_core` and `20261211_070322_release_and_editable_archive`. Use a versioned migration run with schema push disabled on hosted databases. Apply both migrations to a new database before serving the CMS. Confirm the database and backup before an existing database upgrade.
- Editable import operators use validated archive layouts and stable edit rows. Only a revision-checked draft can adopt the canonical homepage. The production importer workflow, invitation and recovery delivery, and artwork accessibility sidecars retain their own review scopes.

## Synthetic CI

The production job builds with CMS disabled and exercises the mounted public fixtures, media allowlist, and closed staff endpoints. A second server starts with CMS explicitly enabled and an invalid configuration to check that public pages and media fail closed even when the preview fixture flag is set. The separate CMS job creates disposable PostgreSQL and object storage services, applies the checked-in migrations, and runs the scoped publication and privacy tests with generated test values. The synthetic test inputs contain no operator accounts or media exports.

The editorial review belongs to [#5](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/5) and its acceptance coverage to [#7](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/7).

## Staff SMTP delivery

Set the following application environment variables to use the school's SMTP relay. The credential pair is optional. Store real credential values in the deployment secret store.

| Environment variable | Synthetic example |
|---|---|
| `SCHOOL_STAFF_SMTP_HOST` | `smtp.example.invalid` |
| `SCHOOL_STAFF_SMTP_PORT` | `587` |
| `SCHOOL_STAFF_SMTP_SECURITY` | `starttls` |
| `SCHOOL_STAFF_SMTP_FROM_ADDRESS` | `staff@example.invalid` |
| `SCHOOL_STAFF_SMTP_FROM_NAME` | `School staff accounts` |
| `SCHOOL_STAFF_SMTP_USER` | `example-relay-user` |
| `SCHOOL_STAFF_SMTP_PASSWORD` | `example-secret-value` |

Use `starttls` for mandatory STARTTLS or `tls` for implicit TLS. Non-loopback relays require one of these modes and certificate validation. Omit both authentication variables for an SMTP relay configured to accept delivery without authentication. The sender name defaults to `School staff accounts`.

For a disposable local sink, set the host to `127.0.0.1`, the port to the sink port, and the mode to `plain`. Development and tests limit delivery to a loopback relay and one reserved `.invalid` recipient per message.

Transport logging stays disabled. Recovery URLs use the configured school origin and carry the token in the browser fragment. Unconfigured or failed mail shows an invitation as delivery pending to the owner. The anonymous recovery acknowledgement stays the same.
