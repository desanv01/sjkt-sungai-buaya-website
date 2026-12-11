# Public URL release

Set the approved HTTPS origin in SCHOOL_PUBLIC_ORIGIN. Set SCHOOL_PUBLIC_INDEXING=true only for the approved production deployment. The application also checks the request Host against that origin. Keep local and protected staging indexing disabled. Those requests get noindex, disallow-all robots and an empty sitemap.

Malay uses the query-free path and Tamil uses ?lang=ta. Canonicals and hreflang preserve the language and omit archive filters. The public sitemap includes effective archive and CMS releases, excluding search, staff, legacy aliases and withdrawn routes.

## Audited legacy paths

| Old path | Canonical path |
| --- | --- |
| `/utama` | `/` |
| `/aktiviti` | `/aktiviti` |
| `/aktiviti/bengkel-matriks` | `/aktiviti/bengkel-matriks` |
| `/aktiviti/kehadiran-ogos` | `/aktiviti/kehadiran-ogos` |
| `/aktiviti/gb-jaya` | `/aktiviti/gb-jaya` |
| `/aktiviti/lawatan-melaka` | `/aktiviti/lawatan-melaka` |
| `/aktiviti/kemerdekaan` | `/aktiviti/kemerdekaan` |
| `/aktiviti/bengkel-motivasi` | `/aktiviti/bengkel-motivasi` |
| `/aktiviti/dekorat-makanan` | `/aktiviti/dekorat-makanan` |
| `/aktiviti/karnival-pendidikan` | `/aktiviti/karnival-pendidikan` |
| `/aktiviti/perbingan-dgn-pengawas` | `/aktiviti/perbingan-dgn-pengawas` |
| `/aktiviti/perhimpunan` | `/aktiviti/perhimpunan` |
| `/aktiviti/bengkel-safe` | `/aktiviti/bengkel-safe` |
| `/aktiviti/merdeka-dihargai` | `/aktiviti/merdeka-dihargai` |
| `/panitia` | `/panitia` |
| `/ekosistem` | `/ekosistem` |
| `/ekosistem/fizikal` | `/ekosistem/fizikal` |
| `/ekosistem/budaya` | `/ekosistem/budaya` |
| `/ekosistem/amalan-terbaik` | `/ekosistem/amalan-terbaik` |
| `/sejarah` | `/sejarah` |
| `/pibg` | `/pibg` |

Compatibility redirects also preserve /takwim and /hubungi. An alias redirects only while its destination is public. Redirects at the old provider require action by its authorized operator.
