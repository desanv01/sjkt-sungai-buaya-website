import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { dirname, relative, resolve, sep } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { transcriptPlacementKey } from '../../scripts/migration/artwork/project-transcripts.mjs'

const school = await realpath(fileURLToPath(new URL('../../', import.meta.url)))
const script = fileURLToPath(new URL('./curated-public.mjs', import.meta.url))
const local = resolve(school, '.school-local')
const call = promisify(execFile)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const run = (...args) => call(process.execPath, [script, ...args], { cwd: school, windowsHide: true })
const json = (path, object) => writeFile(path, JSON.stringify(object))
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

test('curated bundle stays bound, protects an existing runtime, and restores a fresh archive', async () => {
  await mkdir(local, { recursive: true })
  const directory = await mkdtemp(resolve(local, 'curated-public-test-'))
  try {
    const archive = resolve(directory, 'archive')
    await mkdir(resolve(archive, 'derivatives'), { recursive: true })
    const media = {}
    const images = await Promise.all(Array.from({ length: 6 }, async (_, index) => {
      // Test checksum and path behavior with WebP container signatures. Live evidence uses real school files.
      const bytes = Buffer.from('RIFF0000WEBP synthetic fixture ' + index)
      const name = sha(bytes) + '.webp'
      media[name] = bytes.length
      await writeFile(resolve(archive, 'derivatives', name), bytes)
      return { src: '/school-media/archive/' + name, width: 80, height: 50 }
    }))
    const items = [
      { kind: 'inline', id: 'some-approved-placement', image: images[0] },
      { kind: 'inline', id: 'different-placement', image: images[1] },
    ]
    const archiveData = { version: 1, pages: [{ pathname: '/', sections: [{ items }] }], media }
    const archivePath = resolve(archive, 'published-site.json')
    await json(archivePath, archiveData)
    const localCopy = { ms: 'Sekolah contoh', ta: 'சோதனைப் பள்ளி' }
    const image = item => ({ ...item, alt: 'Imej sekolah contoh' })
    const homePath = resolve(archive, 'published-home.json')
    await json(homePath, { version: 1, motto: 'நம் பள்ளி', home: {
      locale: 'ms', schoolName: localCopy, banner: image(images[0]), greeting: localCopy, seasonalGreeting: localCopy,
      notices: [], shortcuts: [], navigation: [],
      activity: { title: localCopy, description: localCopy, href: '/aktiviti', date: '2026-09-14', photos: images.slice(1,4).map(image) },
    } })
    const alternativeKey = sha(items[0].id) + ':' + items[0].image.src
    const altPath = resolve(archive, 'image-alternatives.json')
    await json(altPath, { version: 1, alternatives: { [alternativeKey]: 'Guru menyambut murid baharu.' } })
    const art = resolve(directory, 'artwork.json')
    const approvedArt = { schemaVersion: 1, transcripts: [{
      placementKey: transcriptPlacementKey(items[0].id), partial: false, src: items[0].image.src,
      passages: [{ lang: 'ms', role: 'heading', text: 'Selamat datang' }],
    }] }
    await json(art, approvedArt)
    const bundle = resolve(directory, 'bundle')
    const good = resolve(directory, 'restored')
    const bad = resolve(directory, 'failed')
    const rebound = resolve(directory, 'rebound')
    await run('pack', archive, art, bundle)
    await run('restore', archive, bundle, good)
    const saved = await readFile(resolve(good, 'archive/published-home.json'))
    assert.deepEqual(saved, await readFile(homePath))
    assert.deepEqual(await readFile(resolve(good, 'artwork/bound-public-projection.json')), await readFile(art))
    assert.deepEqual(await readFile(resolve(good, 'archive/image-alternatives.json')), await readFile(altPath))

    const homepageBefore = await readJson(homePath)
    const photoCases = [
      { name: 'banner-only', photos: [] },
      { name: 'expanded-repeated', photos: [images[2], images[1], images[2], images[4], images[0]].map(image) },
    ]
    for (const { name, photos } of photoCases) {
      const variant = { ...homepageBefore, home: { ...homepageBefore.home,
        activity: { ...homepageBefore.home.activity, photos } } }
      const variantBundle = resolve(directory, name + '-bundle')
      const variantRuntime = resolve(directory, name + '-runtime')
      await json(homePath, variant)
      await run('pack', archive, art, variantBundle)
      await run('restore', archive, variantBundle, variantRuntime)
      assert.deepEqual(await readJson(resolve(variantRuntime, 'archive/published-home.json')), variant)
      const variantManifest = await readJson(resolve(variantBundle, 'manifest.json'))
      assert.deepEqual(variantManifest.homeImages.map(({ name }) => name),
        [variant.home.banner, ...photos].map(({ src }) => src.split('/').at(-1)))
    }
    await writeFile(homePath, saved)

    // New archive identity with only a responsive variant. The original description bindings must survive.
    const olderArchive = resolve(directory, 'older-archive')
    await cp(archive, olderArchive, { recursive: true })
    const extra = images[5]
    items[0].image = { ...images[0], variants: [extra, images[0]] }
    await json(archivePath, archiveData)
    await assert.rejects(run('restore', archive, bundle, bad), /different approved revision/)
    await run('rebind', archive, bundle, rebound)
    assert.deepEqual(await readFile(resolve(rebound, 'published-home.json')), saved)
    const manifest = await readJson(resolve(rebound, 'manifest.json'))
    assert.equal(manifest.archive.sha256, sha(await readFile(archivePath)))

    const incremental = resolve(directory, 'incremental')
    await mkdir(resolve(incremental, 'derivatives'), { recursive: true })
    await cp(archivePath, resolve(incremental, 'published-site.json'))
    const extraName = extra.src.split('/').at(-1)
    await cp(resolve(archive, 'derivatives', extraName), resolve(incremental, 'derivatives', extraName))
    const deltaBundle = resolve(directory, 'delta-bundle')
    await assert.rejects(run('rebind', incremental, bundle, deltaBundle), /ENOENT/)
    await run('rebind', incremental, bundle, deltaBundle, '--base', olderArchive)
    const deltaRuntime = resolve(directory, 'delta-runtime')
    await run('restore', incremental, deltaBundle, deltaRuntime, '--base', olderArchive)
    assert.deepEqual(await readdir(resolve(deltaRuntime, 'archive/derivatives')), Object.keys(media).sort())

    for (const { name, photos } of photoCases) {
      const variantBundle = resolve(directory, name + '-bundle')
      const variantRebound = resolve(directory, name + '-rebound')
      const variantRuntime = resolve(directory, name + '-v2')
      await run('rebind', incremental, variantBundle, variantRebound, '--base', olderArchive)
      await run('restore', incremental, variantRebound, variantRuntime, '--base', olderArchive)
      const reboundHome = resolve(variantRuntime, 'archive/published-home.json')
      assert.deepEqual(await readFile(reboundHome), await readFile(resolve(variantBundle, 'published-home.json')))
      const reboundManifest = await readJson(resolve(variantRebound, 'manifest.json'))
      assert.equal(reboundManifest.homeImages.length, 1 + photos.length)
    }

    // Fail during derivative verification after the new output started staging.
    const late = resolve(archive, 'derivatives', images[5].src.split('/').at(-1))
    const bytes = await readFile(late)
    await writeFile(late, Buffer.alloc(bytes.length, 'x'))
    await assert.rejects(run('restore', archive, rebound, bad), /derivative does not match/)
    assert.ok(!(await readdir(directory)).some(name => name.includes('curated-pending') || name.includes('curated-lock') || name === 'failed'))
    assert.deepEqual(await readFile(resolve(good, 'archive/published-home.json')), saved)
    await writeFile(late, bytes)
    await run('restore', archive, rebound, bad)
    await assert.rejects(run('restore', archive, rebound, good), /existing release was preserved/)

    // An artwork binding with the right key but a different image cannot be carried forward.
    approvedArt.transcripts[0].src = images[1].src
    await json(art, approvedArt)
    await assert.rejects(run('pack', archive, art, resolve(directory, 'wrong-binding')), /outside its approved placement/)
    approvedArt.transcripts[0].src = images[0].src
    approvedArt.transcripts[0].passages[0].text = 'Device code: AGKX'
    await json(art, approvedArt)
    await assert.rejects(run('pack', archive, art, resolve(directory, 'private-passage')), /unapproved projection text|unapproved content/)

    const noOptional = resolve(directory, 'no-optional')
    await cp(archive, noOptional, { recursive: true, filter: source => !source.endsWith('image-alternatives.json') })
    const reducedBundle = resolve(directory, 'no-optional-bundle')
    const missingArt = resolve(directory, 'missing-artwork.json')
    await run('pack', noOptional, missingArt, reducedBundle)
    const reduced = await readJson(resolve(reducedBundle, 'manifest.json'))
    assert.deepEqual(reduced.files.map(part => part.name), ['published-home.json'])
    const race = resolve(directory, 'concurrent-restore')
    const results = await Promise.allSettled([run('restore', archive, reducedBundle, race), run('restore', archive, reducedBundle, race)])
    assert.equal(results.filter(item => item.status === 'fulfilled').length, 1)
    assert.deepEqual(await readFile(resolve(race, 'archive/published-home.json')), saved)
  } finally {
    const checked = await realpath(directory)
    assert.equal(dirname(checked), local)
    assert.ok(relative(local, checked).startsWith('curated-public-test-') && !relative(local, checked).includes(sep))
    await rm(checked, { recursive: true, force: true })
  }
})
