import assert from 'node:assert/strict'
import test from 'node:test'
import { boardFiles, originalBoard, filePrefix } from '../domain/family.ts'
import { mediaReady, replacePdf, requireNewConsent, visibleAttachments, videoDestination } from '../domain/family-media.ts'
import { visibleEdition } from '../domain/school-settings.ts'
import { validateBoard } from './family-input.ts'
import { proofChunk, proofFixture, validChunk } from './video-proof.ts'

const key = n => '95239bad-3009-40ce-b094-' + String(n).padStart(12, '0')
const src = n => filePrefix + key(n) + '.webp'
const text = {ms:'Izin disahkan', en:'Approved', ta:'அனுமதி'}
const post = {
  id:key(1), category:'news', date:'2026-09-14', until:'', title:text, body:text, pdf:filePrefix + key(2) + '.pdf',
  photos:[{id:key(3), src:src(4), alt:text, caption:text, consent:'approved', crop:true, focusX:12, focusY:87, rotate:90}],
}
const document = {title:text, poster:src(5), starts:'2026-09-10', expires:'2026-09-16', audience:'pilot'}
const video = {...document, poster:src(6), approved:true, href:'https://youtu.be/PILOTtest01', captions:text, transcript:text}
const board = (edits = {}) => ({...originalBoard, stories:[{...post, document, video, ...edits}]})
const released = (draft, day) => visibleEdition(draft, day, visibleAttachments)

test('PDF replacements refresh generated titles only and exclude editor metadata from visitors', () => {
  const first = replacePdf({...document,title:{...text,ms:''}},undefined,'Reading-v1.PDF')
  assert.equal(first.title.ms,'Reading-v1')
  const saved = validateBoard(board({document:first}),true).stories[0].document
  const next = replacePdf(saved,undefined,'Reading-v2.pdf')
  assert.deepEqual(next.title,{...text,ms:'Reading-v2'})
  assert.deepEqual(released(board({document:next}),'2026-09-12').stories[0].document,{...document,title:next.title})
  assert.equal(next.titleFromFilename,true)
  const manual = validateBoard(board({document:{...first,titleFromFilename:false}}),true).stories[0].document
  assert.deepEqual(replacePdf(manual,'Reading-v1.pdf','Reading-v2.pdf'),manual)
  const legacy = {...document,title:first.title}
  assert.deepEqual(replacePdf(legacy,'Reading-v1.pdf','Reading-v2.pdf'),next)
  assert.deepEqual(replacePdf(legacy,undefined,'Reading-v2.pdf').title,first.title)
  assert.deepEqual(replacePdf(document,'Reading-v1.pdf','Reading-v2.pdf').title,text)
  assert.throws(()=>validateBoard(board({document:{...document,titleFromFilename:'yes'}})))
})

test('reused source retains distinct placement IDs, captions, crop and rotation', () => {
  const draft = board({photos:[...post.photos, {...post.photos[0],id:key(7),rotate:270}]})
  assert.deepEqual(validateBoard(draft, true), draft)
  assert.equal(boardFiles(draft).size,4)
  assert.equal(mediaReady(draft.stories[0]),true)
  for (const invalid of [{rotate:45},{focusX:110},{focusY:-1},{crop:'true'},{decorative:'yes'},{consent:'yes'}]) {
    assert.throws(() => validateBoard(board({photos:[{...post.photos[0], ...invalid}]})))
  }
})
test('new and changed placements cannot remove consent to bypass review', () => {
  const legacy = {id:key(3),src:src(4),alt:text}
  const old = board({photos:[legacy]})
  assert.deepEqual(requireNewConsent(old,old),old)
  for (const next of [old, board({photos:[{...legacy, src:src(8)}]}), board({photos:[{...legacy, id:key(8)}]})]) {
    const checked = requireNewConsent(next,next === old ? originalBoard : old)
    assert.equal(checked.stories[0].photos[0].consent,'pending')
    assert.throws(() => validateBoard(checked,true))
    assert.equal(mediaReady(checked.stories[0]),false)
    assert.equal(boardFiles(released(checked,'2026-09-13')).has(checked.stories[0].photos[0].src),false)
  }
  const noDescription = {...post.photos[0],alt:{...text,ms:''}}
  assert.throws(() => validateBoard(board({photos:[noDescription]}),true))
  validateBoard(board({photos:[{...noDescription,decorative:true}]}),true)
})
test('reference set and serialized public story exclude staff, expired, future or withdrawn material', () => {
  for (const day of ['2026-09-10','2026-09-16']) {
    assert.deepEqual(boardFiles(released(board(),day)),new Set([post.pdf,src(4),src(5),src(6)]))
  }
  for (const draft of [
    released(board(),'2026-09-09'),released(board(),'2026-09-17'),
    released(board({document:{...document,audience:'staff'},video:{...video,audience:'staff'}}),'2026-09-12'),
  ]) {
    assert.deepEqual(boardFiles(draft),new Set([src(4)]))
    assert.equal(JSON.stringify(draft).includes('PILOTtest01'),false)
    assert.equal(draft.stories[0].pdf,'')
    assert.equal(draft.stories[0].document,undefined)
  }
  assert.equal(boardFiles(released(board({audience:'staff'}),'2026-09-12')).size,0)
  assert.equal(boardFiles(released(originalBoard,'2026-09-12')).size,0)
  assert.equal(boardFiles({...originalBoard,settings:{crest:src(9)}}).has(src(9)),true)
})
test('only direct approved video links with a poster and accessible alternatives can reach review', () => {
  assert.equal(videoDestination(video.href),'https://www.youtube.com/watch?v=PILOTtest01')
  assert.equal(videoDestination('https://vimeo.com/123456789'),'https://vimeo.com/123456789')
  for (const href of ['javascript:alert(1)', 'https://vimeo.com.evil/123456',video.href+'?extra=1',
    'https://user@youtu.be/PILOTtest01','http://youtu.be/PILOTtest01','https://youtu.be/..']) {
    assert.equal(videoDestination(href),'')
    assert.throws(() => validateBoard(board({video:{...video,href}}),true))
  }
  for (const edits of [{approved:false},{poster:''},{captions:{...text,ms:''}},{transcript:{...text,ms:''}}]) {
    const draft = board({video:{...video,...edits}})
    assert.deepEqual(validateBoard(draft),draft)
    assert.throws(() => validateBoard(draft,true))
    assert.equal(released(draft,'2026-09-12').stories[0].video,undefined)
  }
  for (const edits of [{audience:'public'},{poster:post.pdf},{starts:'2026-02-30'},{expires:'2026-09-09'}]) {
    assert.throws(() => validateBoard(board({document:{...document,...edits}}),true))
  }
})
test('private upload proof accepts exactly the bounded synthetic fixture in resumable chunks', async () => {
  const fixture = await proofFixture()
  assert.equal(fixture.length,6340)
  for (let offset=0; offset<fixture.length; offset+=proofChunk) {
    const chunk = fixture.subarray(offset,offset+proofChunk)
    assert.equal(validChunk(fixture,offset,chunk),true)
    assert.equal(validChunk(fixture,offset+1,chunk),false)
    const tampered = Buffer.from(chunk)
    tampered[0] ^= 1
    assert.equal(validChunk(fixture,offset,tampered),false)
  }
  assert.equal(validChunk(fixture,fixture.length,Buffer.alloc(0)),false)
})
