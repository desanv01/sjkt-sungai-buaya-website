<h1 align="center">SJK(T) Sungai Buaya</h1>

<p align="center">
  <strong>Publish school news. Keep families informed.</strong><br />
  சுங்கை புவாயா தமிழ்ப்பள்ளி<br />
  A school portal and visual publishing workspace in Malay, English and Tamil.
</p>

<p align="center">
  <a href="docs/phase-5-editing.md">Staff walkthrough</a> ·
  <a href="#get-started">Local demo</a> ·
  <a href="ops/laptop/RECOVERY.md">Recovery guide</a>
</p>

<div align="center">

[![Repository checks](https://github.com/desanv01/sjkt-sungai-buaya-website/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/desanv01/sjkt-sungai-buaya-website/actions/workflows/ci.yml?query=branch%3Amain)
[![Production build](https://github.com/desanv01/sjkt-sungai-buaya-website/actions/workflows/school-ci.yml/badge.svg?branch=main)](https://github.com/desanv01/sjkt-sungai-buaya-website/actions/workflows/school-ci.yml?query=branch%3Amain)
![Node.js](https://img.shields.io/badge/Node.js-24-0d9488)
![Payload CMS](https://img.shields.io/badge/Payload-CMS-0d9488)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-0d9488)

</div>

## Why this portal

A corrected event date should reach the family reading the news card and the teacher checking the activity page. Staff can select that date in the preview, change the source record and review the update before it reaches visitors.

## Features

| For families | For staff |
| --- | --- |
| Read notices, find services and search published activities | Select a headline, date, language or individual photo in context |
| Explore ordered galleries and download released documents | Upload files, record permission, write descriptions and choose a cover |
| Adjust text, contrast and motion | Preview phone layouts, choose themes and configure banners |
| Follow updates in the available languages | Save drafts, submit for review, publish and restore earlier versions |

The interface supports three languages. Imported material keeps its source language where a translation is unavailable.

## Demo

Run the synthetic portal below. Try search, switch languages and open an activity. For the private editing experience, follow the [practice circular](docs/phase-5-editing.md) on an isolated CMS installation. The public checkout contains no school accounts or private archive.

## Get started

Use Node.js 24.24.0 and npm 11.19.0 from a fresh checkout. On Windows, dot-source `./ops/local/Use-SchoolNode.ps1` to select the pinned tools.

```powershell
npm --prefix web ci --cache .cache/npm
npm --prefix web run build
npm --prefix web run start -- --port 3300
```

Open [the local portal](http://127.0.0.1:3300/). This demo runs without a database or object store.

## Configure a private workspace

Use the [local setup guide](ops/local/README.md) and [editorial configuration](docs/cms-editorial.md). Keep secrets in protected runtime configuration. Set `SCHOOL_PUBLISHED_ARCHIVE_DIR` to an approved directory outside the web root containing `published-site.json`, `published-home.json` and `derivatives/` together. New operators should review the [laptop controls](ops/laptop/README.md) before starting services.

## Built with

Next.js, React and TypeScript render the portal and editor. Payload and PostgreSQL manage content and permissions. The laptop profile uses Node.js behind Caddy, with PostgreSQL and SeaweedFS running in Docker.

## Architecture

```text
Family browser  → Caddy → published pages and approved media
Staff browser   → Caddy → authenticated preview → review → publication
                                      ↓
                           PostgreSQL + private object storage
                                      ↓
                           matched encrypted recovery set
```

Releasing a page changes which files visitors may read. A direct media request also checks publication. See [archive delivery](docs/durable-archive.md) and [curated recovery](ops/release/CURATED-CONTENT.md).

## Scope and contributions

The private pilot supports direct editing and encrypted recovery. [Phase 6](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/45) rehearses migration, server recovery and rollback on isolated copies. Public launch requires separate approval. Track [editing verification](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/43) and [server preparation](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/41).

Use synthetic fixtures. Run the following after installing dependencies, then include checks, privacy impact and rollback steps in the pull request.

```powershell
npm --prefix web run lint
npm --prefix web run typecheck
node --import ./web/node_modules/tsx/dist/loader.mjs --test "web/src/app/(staff)/staff/site-links/link-selection.test.mjs" web/src/components/family/directSelection.test.mjs web/src/components/staff/studio/model.test.mjs
npm --prefix web run build
```

## Documentation

- [Teacher and owner walkthrough](docs/phase-5-editing.md)
- [Staff editor](docs/staff-editor.md) and [publishing schedule](docs/scheduled-publishing.md)
- [Operator menu](ops/laptop/MENU.md), [backup and restore](ops/laptop/RECOVERY.md) [Linux rehearsal](ops/laptop/PORTABILITY.md) and [persistent deployment](ops/portable/README.md)

## Feedback

Use [issues](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/new/choose) for reproducible reports with fictitious examples. Report security or privacy concerns directly to the school administrator through an approved private channel. Keep real student data, account details, exports and recordings out of GitHub.

## Licence and school material

No repository-wide licence has been declared. Obtain permission before reusing school content, branding or photographs. Third-party packages and fonts retain their own licence terms.
