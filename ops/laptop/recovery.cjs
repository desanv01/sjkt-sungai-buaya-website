'use strict'

// Verify the laptop exporter format without requiring the original host or its credentials.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const hash = value => crypto.createHash('sha256').update(value).digest('hex')
const digest = /^[a-f0-9]{64}$/
const snapshotId = /^snapshot-\d{13}$/
const GiB = 1024 ** 3

function capacity(dir, required, reserve = 20 * GiB) {
  const { bsize, bavail, blocks } = fs.statfsSync(dir)
  const available = bsize * bavail
  if (!Number.isSafeInteger(required) || required <= 0 || available < required + reserve) {
    throw Object.assign(Error('Insufficient headroom'), { code: 'LOW_SPACE' })
  }
  return { available, required, reserve, critical: bavail / blocks < 0.1 }
}

function regular(file) {
  assert.ok(fs.lstatSync(file).isFile())
  return fs.readFileSync(file)
}

function encrypt(name, contents, key) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(name))
  const data = Buffer.concat([cipher.update(contents), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data])
}

function decrypt(dir, name, key) {
  assert.ok(digest.test(name) || ['database.enc', 'manifest.enc', 'release.enc'].includes(name))
  const data = regular(path.join(dir, name))
  const cipher = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
  cipher.setAAD(Buffer.from(name))
  cipher.setAuthTag(data.subarray(12, 28))
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()])
}

function archiveSummary(site, files) {
  const items = site.pages.flatMap(page => page.sections.flatMap(section => section.items))
  const ofKind = kind => items.filter(item => item.kind === kind)
  const galleries = ofKind('gallery')
  const slides = galleries.flatMap(gallery => gallery.slides)
  const placements = [...slides, ...ofKind('background'), ...ofKind('inline')]
  const sources = new Set(placements.map(item => item.image.src))
  for (const { image } of placements) {
    for (const { src } of [image, ...image.variants]) {
      assert.match(src, /^\/school-media\/archive\/[0-9a-f]{64}\.webp$/)
      assert.ok(Object.hasOwn(site.media, path.basename(src)))
    }
  }
  for (const [name, size] of Object.entries(site.media)) {
    const entry = files.get('archive/derivatives/' + name)
    assert.equal(entry.bytes, size)
    assert.equal(entry.sha256 + '.webp', name)
  }
  const counts = {
    pages: site.pages.length, galleries: galleries.length, slides: slides.length, images: sources.size,
    background: ofKind('background').length, inline: ofKind('inline').length,
    widgets: ofKind('marquee').length + ofKind('countdown').length,
  }
  // These are the fixed published import projections. CMS updates live in the database.
  assert.deepEqual(counts, { pages: 21, galleries: 25, slides: 657, images: 539, background: 23, inline: 26, widgets: 3 })
  return { ...counts, derivatives: Object.keys(site.media).length, orderedSlides: hash(JSON.stringify(slides)) }
}

function verify(dir, keyFile, id, requireRelease = false) {
  assert.match(id, snapshotId)
  assert.ok(fs.lstatSync(dir).isDirectory())
  const key = regular(keyFile)
  const receipt = JSON.parse(regular(path.join(dir, 'verified.json')))
  const manifest = JSON.parse(decrypt(dir, 'manifest.enc', key))
  const { db, assets, media, database, captured } = manifest
  const dump = decrypt(dir, 'database.enc', key)
  assert.equal(dump.subarray(0, 5).toString(), 'PGDMP')
  assert.equal(hash(dump), database)
  assert.equal(receipt.id, id)
  assert.equal(receipt.dump, database)
  assert.equal(receipt.tables, Object.keys(db.tables).length)
  assert.equal(receipt.files, assets.length)
  assert.equal(receipt.objects, media.length)
  assert.ok(Date.parse(receipt.verified) >= Date.parse(captured))
  assert.ok(db.tables.school_content.count >= 21 && db.tables.school_staff.count > 0)
  assert.ok(db.sequences.length > 0 && db.migrations.length > 0)
  const get = item => {
    assert.match(item.sha256, digest)
    const bytes = decrypt(dir, item.sha256, key)
    assert.equal(bytes.length, item.bytes)
    assert.equal(hash(bytes), item.sha256)
    return bytes
  }
  const paths = new Map()
  for (const item of assets) {
    assert.match(item.name, /^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/)
    assert.ok(!paths.has(item.name))
    paths.set(item.name, item)
    get(item)
  }
  const objectKeys = new Set()
  for (const item of media) {
    assert.ok(['private', 'pending'].includes(item.role) && item.Key)
    const name = item.role + '/' + item.Key
    assert.ok(!objectKeys.has(name))
    objectKeys.add(name)
    get(item)
  }
  for (const name of ['manifest.json', 'archive/published-home.json', 'archive/image-alternatives.json', 'artwork/bound-public-projection.json']) {
    assert.ok(JSON.parse(get(paths.get(name))))
  }
  const archive = archiveSummary(JSON.parse(get(paths.get('archive/published-site.json'))), paths)
  let release
  if (requireRelease || manifest.release || receipt.release || fs.existsSync(path.join(dir, 'release.enc'))) {
    assert.equal(manifest.id, id)
    assert.equal(manifest.release, receipt.release)
    release = JSON.parse(decrypt(dir, 'release.enc', key))
    assert.equal(release.id, id)
    assert.equal(release.database, database)
    assert.equal(hash(JSON.stringify(release)), receipt.release)
    assert.deepEqual(release.fonts.map(f => f.name), ['manrope.woff2', 'notosanstamil.woff2', 'manrope-OFL.txt', 'notosanstamil-OFL.txt'])
    for (const font of release.fonts) assert.equal(hash(Buffer.from(font.base64, 'base64')), font.sha256)
  }
  const summary = {
    ...receipt, captured, archive, states: db.states, migrations: db.migrations.length,
    sequences: db.sequences.length, users: db.tables.school_staff.count,
    versions: db.tables._school_content_v.count, navigationVersions: db.tables._school_site_links_v.count,
    pending: media.filter(x => x.role === 'pending').length,
    mediaBytes: media.reduce((sum, item) => sum + item.bytes, 0),
    fileBytes: assets.reduce((sum, item) => sum + item.bytes, 0),
    fonts: release?.fonts.filter(f => f.name.endsWith('.woff2')).length ?? 0,
  }
  return { manifest, summary, get, dump, release }
}

module.exports = { verify, archiveSummary, capacity, hash, regular, encrypt, snapshotId, GiB }
