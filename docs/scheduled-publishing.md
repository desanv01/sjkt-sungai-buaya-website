# Scheduled publishing

An owner or publisher opens **Jadual penerbitan** from a managed content record. The form accepts Malaysia time and targets the saved revision shown when the editor opened. A newer save supersedes a pending publish. Explicitly scheduled withdrawal tracks the active release. A newer public release survives a withdrawal set for an earlier release.

Publication, withdrawal, the public revision counter and the resulting schedule state commit in one PostgreSQL transaction. The scheduler checks the actor's role and record access when a publish or explicit withdrawal becomes due. A withdrawal chosen when scheduling publication still applies to that release. It removes the public page, archive entry and search result. A current-notice end date belongs to notice presentation and uses a separate setting.

## Runtime setup

Apply the existing migrations, including 20261211_073000_publication_schedules, before enabling SCHOOL_PUBLICATION_SCHEDULING=true. Set the flag on the always-on Node server and restart it. On an always-on Node server, the runner checks due actions at startup and every five seconds. For Vercel Preview, see the [private pilot maintenance procedure](private-pilot.md). Persisted schedules remain eligible after a restart. Public snapshots and archive media checks also process due actions before reading release visibility.

## Verification

From the school checkout root with the local CMS environment initialized, use the loopback database for synthetic tests.

    node --env-file=.school-local/cms.env --import ./web/node_modules/tsx/dist/loader.mjs web/src/cms/scheduling/scheduling.integration.test.mjs

For HTTP acceptance, sign in as a synthetic owner, open the editor link, and schedule publication and choose a withdrawal time. Keep a second anonymous browser context open. Check the notice, search and archive media before publication, during the publication window and after withdrawal. Allow the process to reach both deadlines without issuing public requests to test the background runner independently.
