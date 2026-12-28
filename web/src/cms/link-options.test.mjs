import assert from 'node:assert/strict'
import test from 'node:test'
import { projectSiteLinks, publicLinkPath } from './link-options.ts'
import { releaseTargets } from './release-links.ts'

const label = {ms:'Kalendar',en:'Calendar',ta:'நாட்காட்டி'}
const entry = {label,href:'/kalendar/',newTab:true,icon:'calendar'}
const hidden = {...entry,hidden:true,href:'/not-public'}
test('navigation preserves translated labels, order and new tab preference, hiding full submenus', () => {
  const draft = {customNavigation:true,customShortcuts:true,navigation:[
    {id:'pilot',label,children:[entry,hidden,{label,href:'/berita',icon:'unknown'}]},
    {...hidden,children:[{label,href:'/private'}]},
  ],shortcuts:[hidden,entry]}
  const view = projectSiteLinks(draft)
  assert.equal(view.navigation.length,1)
  const [first,second]=view.navigation[0].children
  assert.equal(first.href,'/kalendar')
  assert.deepEqual(first.label,label)
  assert.equal(first.newTab,true)
  assert.equal(first.icon,'calendar')
  assert.equal(second.href,'/berita')
  assert.equal(second.icon,undefined)
  assert.deepEqual(view.shortcuts,[{...entry,href:'/kalendar'}])
  assert.deepEqual([...releaseTargets(draft)],['/kalendar','/berita'])
})
test('menu destination checks never expose nonlocal addresses, draft tools or direct media links', () => {
  for (const path of ['//example.org','https://example.org','/staff','/api/staff','/admin','/school-media/edition','/a?b','/a/../staff']) {
    assert.equal(publicLinkPath(path),undefined)
    assert.deepEqual(projectSiteLinks({customShortcuts:true,shortcuts:[{label,href:path}]}).shortcuts,[])
  }
  assert.equal(publicLinkPath('/'),'/')
  const old = {label:{ms:'Ujian'},href:'/kalendar'}
  assert.deepEqual(projectSiteLinks({customShortcuts:true,shortcuts:[old]}).shortcuts,[old])
})
