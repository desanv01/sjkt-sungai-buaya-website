# Phase 4 school editor and release guide

This guide covers the V3 private review. The laptop address works on the review computer while its local services are running. The public source repository contains synthetic test material. School exports, user accounts, proof screenshots and object data stay in private storage.

## Before editing

1. Open [the staff workspace](http://127.0.0.1:3433/staff/family). Sign in with the account assigned to you. The school visitor site has no public registration workflow.
2. Pick English, Bahasa Melayu or Tamil for the controls. Choose the page language separately. Check the selected language before typing. A fallback means an original will appear when a translation is absent.
3. Check whether you are editing the homepage, an individual page, or the menu. Each can have a separate saved draft. A saved change may still be awaiting review.
4. Read the revision, status and page title. Use **Full preview** to judge text and spacing at visitor size. A scaled desktop preview inside the editor can look smaller.

## Who can do what

| Person | Allowed scope | What needs someone else |
| --- | --- | --- |
| Visitor | Open current public pages, search and use released media | No access to staged changes or private files |
| Contributor or teacher | Edit assigned records, add private files, preview and submit changes | A publisher or owner releases a record. Creating new records requires the additional grant. |
| Publisher | Review, publish, withdraw or restore assigned records. Scheduling also requires the feature to be enabled. | The owner manages whole-site settings and signs off the family homepage. |
| Owner | Review school-wide content, confirm photo decisions, manage access, menus, design, banners and publication | School decisions on consent, official copy and public launch remain with the school. |

Assignment to an ordinary record does not grant access to all school content. Removing a grant or changing a role invalidates the previous session. Sign in again to see the current scope. Do not share test accounts with real staff.

## Publish a school announcement

1. Open **Content desk** and choose News, Announcements, Gallery, Achievement or Activity. Use **Original announcements** or **All pages** for previously imported material. A new-post count does not include the entire archive.
2. Enter the title, date and body. Add translations where available. Choose the audience and check the date range in Malaysia time. A visibility window applies to content after publication. It does not approve or publish a draft.
3. Choose or upload the photographs. Check the order, cover, captions, alternative text and permissions. Review a PDF using its open action. Confirm the title and that the file contains the correct circular.
4. Wait for the saved state. Open Preview, try a phone and a tablet, and reset the preview date to Today. Check headings, long text, the correct file and the intended photos.
5. A teacher submits the draft. The owner compares the changes with the current publication. Check both homepage and page changes if the editor lists both. Publish only the intended revision after reviewing the confirmation.
6. Check the visitor link in a separate signed-out browser session. Open its attachment and use search. To correct it, edit the same record and republish. Visitors keep the earlier version until the new release.

## Photo decisions and documents

- An image awaiting permission stays held when removed from a draft. Deleting the draft placement does not authorize a new use. The owner must record an explicit decision for the image before reuse.
- The V3 profile checks held files when opening the Home page image picker and again during release, including releases of restored content. A hold on a new draft does not by itself withdraw a previously published story. If existing content must come down, withdraw the live use and verify all other public placements.
- Review captions and alternative text after replacement. **Restore original photo** is disabled when the original is already selected. Test a replacement in preview before approving it.
- Reorder within an album, then confirm the first and last image on a phone. Repeated appearances can be intentional. Compare placements and captions before deduplicating any original.
- After replacing or withdrawing a document, open the old and new URLs signed out. A file still used by another publication may remain available through that use.
- The private test video is generated colour bars. The school’s historical recordings and general video upload remain outside this release.

## Pages, menus and appearance

| Task | Steps and checks |
| --- | --- |
| Existing activity | Open All pages, find its title, select the element on the canvas, edit, save, and review Current version against Draft. Check the year filter and related items in the activity archive. |
| Home banner | Open the banner on the canvas, add alternative text and check the mobile crop. To see a rotation, two approved slides must be active together. Try the sample without publishing. |
| News and achievements | Check eligible items, order, timing and transitions. Hover, focus, a hidden tab, pause or reduced motion may stop automatic movement. |
| School appearance | Preview a preset, adjust the five colours, type sizes, weights, line spacing, layout, card and link styles. Check the contrast guidance. Previewing a palette on one page is temporary until applied to the school draft. A visitor preference can override the school default. |
| Navigation | Open Menus and services. Expand the list of destinations that would disappear. Compare on a phone. Copy the published menu if you need to start over, then check services separately. A missing menu link leaves the published page at its URL. |
| Narrow screens | Open the drawer to reach Pages or Insert. Close it before judging the editing canvas. Try Fit to window and 100%. Return focus to the button that opened a dialog. |

## Recovery

| Symptom | Action |
| --- | --- |
| Two people changed the same record | Stop and compare the current and local versions. Keep the text you need, reload the approved source and apply the intended change once. |
| Save failed or offline | Keep the tab open, check the connection and retry. Temporary work retained inside the tab can be lost on reload, sign-out or close. Wait for a confirmed save before leaving. |
| Preview did not load | Use Retry and wait for the canvas. Check the selected record and language again before saving. |
| Incorrect publication | Withdraw the affected item if necessary. Check the signed-out page, search and files. In History open the desired revision, restore as a draft, review and publish deliberately. For artwork-only changes, use banner restoration to preserve newer stories. |
| Cannot access a page | Ask the owner to check the assigned record, active account and role. A new sign-in is needed after access changes. |

## Operator release procedure

1. Record the source commit, build ID, migration ledger, published and draft revisions, page digest, version count and media inventory. Take a protected backup and keep its recovery key separate. Read the [laptop operator guide](../ops/laptop/README.md).
2. Rehearse on separate PostgreSQL and object storage. Validate schema preflight and apply migrations in order through `20261227_050000_link_options`. Keep the media records, approval history and V3 configuration together. An earlier server profile must not be attached to a database containing pending decisions without equivalent safeguards.
3. Build from the locked school dependencies. Run lint, TypeScript, the domain tests, the isolated staff database and media tests, and the synthetic CI workflows. Check both a fresh schema and an upgrade. Compare the checksums and ordered placements of the restored archive.
4. Exercise anonymous, teacher, publisher and owner flows. Check draft isolation, consent, stale saves, rejected changes, approval, publication, withdrawal, restoration and session revocation. Compare public pages to the same revision in the private preview at matching CSS widths. Account for staff-only UI and counter suppression.
5. Confirm keyboard navigation, visible focus, modal escape and focus return, reduced motion, readable long Tamil text, phone layouts, image decoding and transfer size. Automated checks cannot establish physical device or screen-reader acceptance.
6. Before switching builds compare the pilot state with the baseline. If school edits occurred, preserve them and reconcile first. Keep the previous build available. After switching, verify health, public routes, authentication boundaries, school content and media counts again.
7. If startup or smoke tests fail, restore the previous application build and verify it before continuing. For data recovery use the matching encrypted backup, archive and object store in a clean environment. Never overwrite a newer school revision with a practice snapshot.
8. Review [the repository checks](../.github/workflows/ci.yml) and [school CI](../.github/workflows/school-ci.yml). A code merge alone does not authorize a hosting change. Retain browser evidence privately.

## Remaining school decisions

Keep live menu and content approvals with the owner. Confirm official details, translations, dates, media decisions and staff assignments during handover. Real identity and email configuration, remote exposure, unattended recovery, migration to another machine and public launch have separate acceptance steps.
