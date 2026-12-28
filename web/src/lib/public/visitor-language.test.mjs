import test from 'node:test'
import assert from 'node:assert/strict'
import { labels, localize, localizedHref } from './content.ts'
import { contentLocale } from './release-routing.ts'

test('each portal label has three translations, with the school language as default', () => {
  for (const lang of ['ms','ta','en']) {
    assert.equal(contentLocale(lang),lang)
    for (const text of Object.values(labels)) assert.ok(text[lang]?.trim())
  }
  for (const value of [undefined, ['en','ta'], 'fr']) assert.equal(contentLocale(value), 'ms')
})
test('English preserves the original where no translated version is available', () => {
  assert.deepEqual(localize({ms:'BENGKEL MOTIVASI'},'en'),{text:'Motivational workshop',lang:'en'})
  assert.deepEqual(localize({ms:'BENGKEL MOTIVASI',en:'New school title'},'en'),{text:'New school title',lang:'en'})
  assert.deepEqual(localize({ms:'Ujian kelas'},'en'),{text:'Ujian kelas',lang:'ms'})
  assert.equal(localize({ms:'',ta:'தமிழ்'},'en').lang,'ta')
})
test('language retains the selected page, query, album identifiers and fragment', () => {
  const path='/galeri?album=a%2Fb&tahun=2026&lang=ta#foto'
  assert.equal(localizedHref(path,'en'),'/galeri?album=a%2Fb&tahun=2026&lang=en#foto')
  assert.equal(localizedHref(path,'ms'),'/galeri?album=a%2Fb&tahun=2026#foto')
  for(const external of ['https://school.example/','//school.example','#foto','/school-media/edition/sample']) assert.equal(localizedHref(external,'en'),external)
})
