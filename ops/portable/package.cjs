'use strict'

// A source bundle built exclusively from committed school blobs. Never walk the workstation.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { hash, regular } = require('../laptop/recovery.cjs')
const root = path.resolve(__dirname, '../..')
const manifest = 'MANIFEST.json'
const required = ['web/package.json', 'web/package-lock.json', 'web/src/migrations/index.ts',
  'web/next.config.mjs', 'web/src/app/(public)/page.tsx', 'web/src/app/(staff)/staff/page.tsx',
  'ops/laptop/compose.yaml', 'ops/laptop/Caddyfile', 'ops/laptop/recovery.cjs',
  'ops/laptop/service.cjs', 'ops/laptop/guard.cjs', 'ops/laptop/drain.cjs', 'ops/laptop/readiness.cjs',
  'ops/laptop/health.cjs', 'ops/laptop/ownership.cjs', 'ops/portable/acceptance.cjs', 'ops/portable/artwork.cjs', 'ops/laptop/connection-check.cjs', 'ops/laptop/journal.cjs',
  'ops/laptop/backup.cjs', 'ops/laptop/recovery-target.cjs', 'ops/laptop/recovery-web.cjs',
  'ops/portable/server.cjs', 'ops/portable/storage.cjs', 'ops/portable/package.cjs',
  'ops/portable/school-data.service', 'ops/portable/school-server.service',
  'ops/portable/README.md', 'ops/portable/server.env.example']
const write = (file, data) => fs.writeFileSync(file, data, { flag: 'wx', mode: 0o600 })
const git = (args, input) => execFileSync('git', ['-C', root, ...args], {
  windowsHide: true, input, maxBuffer: 128 * 1024 ** 2, stdio: ['pipe', 'pipe', 'pipe'],
  env: Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name))),
})

function allowed(file) {
  if (!/^[\w.()[\]/-]+$/.test(file) || file.split('/').some(name =>
    !name || name.startsWith('.') || /^(?:private|exports|node_modules|backups|coverage)$/i.test(name))) return false
  return /^(?:README\.md|docs\/[\w.-]+\.md)$/.test(file) ||
    /^web\/(?:AGENTS\.md|STAFF-DESIGN\.md|eslint\.config\.mjs|next\.config\.mjs|package(?:-lock)?\.json|tsconfig\.json)$/.test(file) ||
    /^web\/src\/.+\.(?:js|mjs|ts|tsx|css)$/.test(file) ||
    /^web\/src\/(?:migrations\/\d+_[a-z_0-9]+\.json|domain\/legacy-routes\.json|cms\/pilot-test-pattern\.mp4)$/.test(file) ||
    /^web\/src\/fonts\/(?:manrope|notosanstamil)(?:\.woff2|-OFL\.txt)$/.test(file) ||
    /^ops\/(?:laptop|portable)\/(?:Caddyfile|compose\.yaml|(?:recovery|server)\.env\.example|[\w.-]+\.(?:cjs|md|service))$/.test(file)
}

function source(revision) {
  assert.match(revision, /^[0-9a-f]{40}$/)
  assert.equal(fs.realpathSync(git(['rev-parse', '--show-toplevel']).toString().trim()), fs.realpathSync(root))
  assert.equal(git(['rev-parse', 'HEAD']).toString().trim(), revision)
  const entries = git(['ls-tree', '-rz', revision, '--', 'web', 'ops/laptop', 'ops/portable', 'README.md', 'docs'])
    .toString().split('\0').filter(Boolean).map(entry => {
      const [, id, file] = /^100(?:644|755) blob ([a-f0-9]{40})\t(.+)$/.exec(entry) || []
      assert.ok(id, 'Only regular Git files are permitted')
      return { id, file }
    }).filter(({ file }) => {
      // Windows supervision scripts have no role on the dedicated host.
      if (/^ops\/laptop\/(?:Get-Caddy\.ps1|watchdog\.(?:ps1|wsf))$/.test(file)) return false
      assert.ok(allowed(file), 'Unreviewed package path ' + file)
      return true
    })
  const blobs = git(['cat-file', '--batch'], entries.map(e => e.id + '\n').join(''))
  let offset = 0
  const files = new Map()
  for (const { id, file } of entries) {
    const next = blobs.indexOf(10, offset)
    const [oid, kind, size] = blobs.toString('ascii', offset, next).split(' ')
    assert.ok(oid === id && kind === 'blob' && /^\d+$/.test(size))
    offset = next + 1
    files.set(file, blobs.subarray(offset, offset + Number(size)))
    offset += Number(size)
    assert.equal(blobs[offset++], 10)
  }
  assert.equal(offset, blobs.length)
  return files
}

function describe(revision, files) {
  assert.match(revision, /^[a-f0-9]{40}$/)
  for (const name of required) assert.ok(files.has(name), 'Missing file ' + name)
  const names = [...files.keys()].sort()
  assert.equal(new Set(names.map(name => name.toLowerCase())).size, names.length)
  const records = names.map(file => {
    assert.ok(allowed(file))
    return { file, bytes: files.get(file).length, sha256: hash(files.get(file)) }
  })
  const { packageManager, dependencies } = JSON.parse(files.get('web/package.json'))
  assert.equal(packageManager, 'npm@11.19.0')
  const images = [...files.get('ops/laptop/compose.yaml').toString().matchAll(/^    image: (\S+@sha256:[0-9a-f]{64})$/gm)].map(m => m[1])
  assert.equal(images.length, 2)
  return { format: 1, revision, node: '24.24.0', packageManager, caddy: '2.11.9', dependencies, images, records }
}

function verify(directory, digest) {
  assert.match(digest, /^[0-9a-f]{64}$/)
  assert.ok(fs.lstatSync(directory).isDirectory())
  const bytes = regular(path.join(directory, manifest))
  assert.equal(hash(bytes), digest, 'Manifest digest mismatch')
  const declared = JSON.parse(bytes)
  const files = new Map()
  function visit(dir, prefix) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const name = prefix + entry.name
      const target = path.join(dir, entry.name)
      if (name === manifest) continue
      if (entry.isDirectory()) {
        assert.ok(declared.records.some(record => record.file.startsWith(name + '/')), 'Extra directory')
        visit(target, name + '/')
      } else {
        assert.ok(entry.isFile() && allowed(name), 'Unapproved file')
        files.set(name, regular(target))
      }
    }
  }
  visit(directory, '')
  assert.deepEqual(describe(declared.revision, files), declared)
  return { revision: declared.revision, files: files.size, sha256: digest }
}

function pack(directory, revision) {
  const outside = path.relative(fs.realpathSync(root), fs.realpathSync(path.dirname(directory)))
  assert.ok(outside.startsWith('..' + path.sep) || outside === '..' || path.isAbsolute(outside))
  const files = source(revision)
  const bytes = JSON.stringify(describe(revision, files), null, 2) + '\n'
  fs.mkdirSync(directory, { mode: 0o700 })
  for (const [file, contents] of files) {
    const target = path.join(directory, file)
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
    write(target, contents)
  }
  write(path.join(directory, manifest), bytes)
  return verify(directory, hash(bytes))
}

module.exports = { allowed, describe, verify, pack, source }
if (require.main === module) {
  const [action, dir, expected, ...extra] = process.argv.slice(2)
  assert.ok(['pack', 'verify'].includes(action) && path.isAbsolute(dir) && !extra.length)
  console.log(JSON.stringify((action === 'pack' ? pack : verify)(dir, expected)))
}
