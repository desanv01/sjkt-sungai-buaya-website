<div align="center">

# SJK(T) Sungai Buaya

சுங்கை புவாயா தமிழ்ப்பள்ளி

**A Malay and Tamil school website and publishing workspace for families and teachers.**

[![Repository checks](https://github.com/desanv01/sjkt-sungai-buaya-website/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/desanv01/sjkt-sungai-buaya-website/actions/workflows/ci.yml?query=branch%3Amain)
[![Production build](https://github.com/desanv01/sjkt-sungai-buaya-website/actions/workflows/school-ci.yml/badge.svg?branch=main)](https://github.com/desanv01/sjkt-sungai-buaya-website/actions/workflows/school-ci.yml?query=branch%3Amain)

[Development roadmap](https://github.com/desanv01/sjkt-sungai-buaya-website/issues) · [Public site and design](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/4) · [Launch and handover](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/8)

</div>

## Explore the public site

**Utama** brings together notices, school shortcuts and activities. **Sekolah** covers school history, the school environment and public contact information. **Aktiviti**, **Panitia** and **PIBG** lead to an archive of reports and ordered photo galleries. Search and navigation cover the mounted archive, including searchable artwork text where transcripts are available. **Tema** starts with Johor Blue and also offers Navy and Teal and Green and Gold.

## Staff publishing

With the CMS configured, staff sign in at `/staff` to edit assigned bilingual drafts, preview the homepage and imported pages, and request review. Authorized publishers can publish, withdraw or restore a saved version. The public application uses Next.js and React, with Payload, PostgreSQL and private S3-compatible storage for editorial data and uploads. [Editorial setup and verification](docs/cms-editorial.md)

Teachers can prepare bilingual drafts, order gallery photos and preview saved changes. Authorized publishers can schedule publication and withdrawal. Owners can manage navigation and quick links. The protected Vercel staging build uses sample content. A school-data pilot still requires approved hosting and staff signoff. Follow [staff editing and preview](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/5), [migration](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/6) and [acceptance and recovery](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/7).

## Release storage

The [private archive guide](docs/durable-archive.md) covers content checksums, storage permissions and rollback. Keep the deployment isolated from personal projects. The public checkout contains no school photo library, private exports or staff accounts.

## Run a synthetic local preview

Use Node.js 24.24.0 and npm 11.19.0. Run these PowerShell commands from a fresh school repository checkout. On Windows, `./ops/local/Use-SchoolNode.ps1` can provision and select the pinned versions when dot-sourced.

```powershell
npm --prefix web ci --cache .cache/npm
npm --prefix web run build
npm --prefix web run start -- --port 3300
```

Open [the local portal](http://127.0.0.1:3300/). A fresh checkout serves a synthetic homepage without a database, object store or school credentials.

## Run with an approved public archive

The same build can read an approved export from a directory outside `web/public`. Set `SCHOOL_PUBLISHED_ARCHIVE_DIR` to the absolute path of that directory before starting the local server.

```powershell
$env:SCHOOL_PUBLISHED_ARCHIVE_DIR = 'C:\path\to\approved-published-content'
npm --prefix web run start -- --port 3300
```

Mount `published-site.json`, `published-home.json` and `derivatives/` together. The archive lists eligible WebP derivatives, and the companion homepage projection supplies the approved homepage text and navigation. GitHub CI starts the same production build with a generated archive and verifies public routes and allowlisted media. Keep school exports, original media and credentials in school-controlled storage. [Local setup and projection format](ops/local/README.md) · [Curated content recovery](ops/release/CURATED-CONTENT.md)
