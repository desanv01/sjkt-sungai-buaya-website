<div align="center">

# SJK(T) Sungai Buaya

**A bilingual school website and publishing workspace for families and teachers.**

[Development roadmap](https://github.com/desanv01/sjkt-sungai-buaya-website/issues) · [Browser design and review](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/4)

</div>

## Explore the site

**Utama** brings together notices, school shortcuts, and activities. **Sekolah** covers history, the school environment, and public contact information. **Aktiviti**, **Panitia**, and **PIBG** preserve the school’s reports and media archive.

The design uses navy and teal by default, with school green and gold available through **Tema**. Malay and Tamil text remain readable as text, alongside the school’s published artwork.

## Behind the scenes

The project uses Next.js, Payload, PostgreSQL, and S3-compatible media storage. The teacher workspace shares the public page renderer so staff can preview the same page before release. The code repository uses synthetic fixtures. School originals and private exports stay in school-controlled storage.

Runtime setup and clean-checkout CI are tracked in [Phase 2](https://github.com/desanv01/sjkt-sungai-buaya-website/issues/2).
