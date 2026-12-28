import assert from 'node:assert/strict'
import test from 'node:test'
import { activeStaffLanguage, editorPath, savedStaffLanguage, useStaffLanguage } from './editor-language.ts'
import { staffLanguages, staffLoginDestination } from '../../cms/staff-routing.ts'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { locales, translator } from '../../components/family/labels.ts'
import { studioLabels } from '../../components/staff/studio/labels.ts'

const expected = {
  ms: ['Simpan draf', 'Terbitkan', 'Kapsyen'],
  en: ['Save draft', 'Publish', 'Caption'],
  ta: ['வரைவைச் சேமி', 'வெளியிடு', 'விளக்கம்'],
}

for (const ui of locales) for (const lang of locales) {
  test('staff interface ' + ui + ' with page content ' + lang, () => {
    const t = studioLabels(ui)
    assert.deepEqual(expected.ms.map(t), expected[ui])
    assert.notEqual(translator(ui)('interface'), translator(ui)('content'))
    for (const href of ['/staff/family', '/staff?pages=1', '/staff?id=3&field=title',
      '/staff/records', '/staff/author?new=notice', '/staff/site-links', '/staff/invitations',
      '/staff?id=9&field=photo%3Agallery-2', '/staff?id=7&field=notice%3Akey-1']) {
      const next = editorPath(href, ui, lang)
      const result = new URL(staffLoginDestination(next, true), 'https://example.invalid')
      assert.equal(result.pathname + result.search, next)
      assert.equal(result.searchParams.get('ui'), ui)
      assert.equal(result.searchParams.get('lang'), lang)
      assert.equal(editorPath(next, ui, lang), next)
      for (const [key, value] of new URL(href, result).searchParams) assert.equal(result.searchParams.get(key), value)
    }
  })
}

test('controls stay disabled in server markup until the client reads the language', () => {
  function Control() {
    const [lang,,ready] = useStaffLanguage('ta')
    return createElement('select',{lang,disabled:!ready})
  }
  const markup=renderToStaticMarkup(createElement(Control))
  assert.match(markup,/lang="ta"/u)
  assert.match(markup,/disabled/u)
})

test('a valid UI request wins without changing saved UI or depending on content language', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  let stored
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem: key => key === 'school-staff-language' ? stored : null,
  }})
  for (stored of locales) {
    for(const lang of locales) {
      assert.equal(staffLanguages({lang}), 'lang='+lang)
      assert.equal(activeStaffLanguage('?lang='+lang),stored)
      assert.equal(activeStaffLanguage('?ui=invalid&lang='+lang),stored)
      for(const ui of locales) {
        assert.equal(activeStaffLanguage('?'+staffLanguages({lang,ui})),ui)
        assert.equal(savedStaffLanguage(),stored)
      }
    }
  }
  assert.equal(staffLanguages({lang:'ta',ui:'unsupported'}),'lang=ta')
  assert.equal(staffLanguages({ui:'ms'}),'ui=ms')
  stored = 'invalid'
  assert.equal(savedStaffLanguage(), undefined)
  assert.equal(activeStaffLanguage('?lang=ta'),'ms')
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, get() { throw Error('blocked') }})
  assert.equal(savedStaffLanguage(), undefined)
  assert.equal(activeStaffLanguage('?ui=ta&lang=en'),'ta')
  assert.equal(activeStaffLanguage(''),'ms')
  assert.equal(staffLoginDestination('/staff?id=9&ui=unknown&lang=ms', true), '/staff?id=9&lang=ms')
  assert.equal(editorPath('/staff/preview/9?lang=ta', 'en', 'ms'), '/staff/preview/9?lang=ta')
})
