# School homepage editing pilot · V3.0

Approved scope for this milestone is phases 1, 2 and 5. The family review is required before expanding the dashboard across the other records or advancing deployment. This is a local pilot.

- Baseline is the school editor at 22aeb0e. Its server, archived publication, staff test data and drafts stay separate. The new worktree has its own application, cookie namespace, DB and object storage.
- Test the homepage edition as an assigned teacher and owner. Check the banner, second slide, phone artwork, transitions, translations, story, ordered photos, PDF, review, publication, withdrawal and restoration. Changes must survive reload and remain invisible to a separate visitor until approved.
- School staff outside the homepage assignment retain their existing record-level editor. Production sign-in, wider translation and editing coverage, historical videos, a remote tunnel, portfolio migration and public launch are outside this checkpoint.
- Use the private pilot runtime only. No production school data, credentials or private evidence belongs in source control.


## First walkthrough

Open the private homepage editor at http://127.0.0.1:3433/staff/family on the review laptop. Use the local owner profile. The interface language selector is independent of the content language. English applies to the pilot editor, local sign-in and newly authored homepage content. The existing archive retains its current language coverage.

1. Select the actual welcome banner on the canvas. Replace the image, set a mobile version, and add a Malay description. Use Back to add a second slide. Adjust order and transition, undo and redo.
2. Choose New news item. Enter the Malay title and body. Enter English or Tamil translations with the content switch. Add three sample images and a PDF. Choose a cover and replace another photo. The section picker also offers announcements and galleries.
3. Try phone preview and compare a separate visitor session. The draft should survive reload and remain private.
4. An assigned teacher can submit their changes. The owner reviews the saved revision before publishing to this laptop. Visit the home and open the story as a visitor. Confirm the correct language, photo order and file download.
5. Withdraw the test item, review and publish. Check the direct story link, search and file access. History offers restoration of the full edition or the banners alone. Both make a private draft requiring deliberate publication.
6. Give each tester a turn without guidance. Record where the interface was confusing and what the tester expected instead. Keep other phases paused for feedback.

## Verification summary

The local production build, application lint, TypeScript, synthetic role tests and protected file checks passed. Browser checks covered banner selection, image replacement, ordering, undo, redo, three languages, mobile art, automatic advancement, pausing, PDF upload, restoring, search and withdrawal. Nine widths were checked for editor toolbar overflow in all three interface languages. A controlled restart preserved the restored publication. Earlier synthetic revisions and private test files remain in the pilot history. Technical checks do not replace family acceptance.

The supervised process runs on this laptop while it is awake. Unattended startup after a reboot, off-device recovery, remote access, real staff onboarding and the other pages' visual controls remain outside this handoff.
