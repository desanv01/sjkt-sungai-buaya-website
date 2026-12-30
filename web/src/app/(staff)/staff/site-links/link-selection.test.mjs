import assert from 'node:assert/strict'
import test from 'node:test'
import { publicSample } from '../../../../lib/public/content.ts'
import { projectSiteLinks, publicShortcutPath } from '../../../../cms/link-options.ts'
import { linkContext } from './link-context.ts'
import { proposedLinks } from './link-review.ts'
import { copiedRow, readLinkTarget, resolveLinkTarget } from './link-selection.ts'

const context = linkContext(publicSample, [], new Map(), {}, 12)
const defaults = {navigation:[],shortcuts:[],customNavigation:false,customShortcuts:false}
const resolve = (surface,link,data=defaults) => resolveLinkTarget({surface,link,lang:'ta',field:'label'},data,context)
const sample = {label:{ms:'Ujian',ta:'சோதனை'},href:'/kalendar'}

test('link intent keeps editor and content languages separate and rejects ambiguous queries',()=>{
  const read = search => readLinkTarget(new URLSearchParams(search))
  assert.equal(read('ui=en&lang=ms'),undefined)
  assert.deepEqual(read('ui=en&lang=ta&link=%23profil-sekolah&surface=shortcuts'),
    {surface:'shortcuts',lang:'ta',field:'label',link:'#profil-sekolah'})
  for(const search of ['lang=ta&surface=navigation','lang=ta&surface=other&link=abc',
      'lang=ta&lang=en&surface=navigation&link=home','lang=en&surface=navigation&link=home&link=contact',
      'lang=xx&surface=navigation&link=home','surface=navigation&link=home&field=unknown&lang=en']) {
    assert.equal(read(search),null)
  }
})

test('calendar in a default submenu, a shortcut and a fixed information row have distinct sources',()=>{
  const before=structuredClone(defaults)
  const target=resolve('navigation','calendar')
  assert.equal(target.kind,'default')
  assert.equal(copiedRow(target.copy,target.item).href,'/kalendar')
  assert.equal(target.copy.find(row=>row.children?.includes(copiedRow(target.copy,target.item))).label.ms,context.defaults.navigation[1].label.ms)
  assert.equal(resolve('information','/kalendar').kind,'fixed')
  assert.equal(resolve('footer','/kalendar').kind,'fixed')
  assert.equal(resolve('shortcuts','/kalendar').kind,'default')
  assert.equal(resolve('shortcuts','/not-a-school-page').kind,'missing')
  assert.equal(resolve('navigation','/kalendar').kind,'missing')
  const parked=resolve('navigation','calendar',{...defaults,navigation:[sample]})
  assert.equal(parked.parked,true)
  assert.equal(copiedRow(parked.copy,parked.item).href,'/kalendar')
  assert.deepEqual(defaults,before)
})

test('the profile disclosure survives copying, saving, projecting and selecting a service',()=>{
  const selection=resolve('shortcuts','#profil-sekolah')
  const copy=selection.copy
  assert.equal(copiedRow(copy,selection.item).href,'/#profil-sekolah')
  const menu={...defaults,customShortcuts:true,shortcuts:copy.map((item,i)=>({...item,id:'row'+i,key:'key'+i}))}
  const service=projectSiteLinks(menu).shortcuts[0]
  assert.equal(service.href,'#profil-sekolah')
  assert.equal(service.id,'shortcut-row0')
  assert.deepEqual(proposedLinks(menu,context).shortcuts.map(item=>item.href),context.defaults.shortcuts.map(item=>item.href))
  const published=linkContext(publicSample,[],new Map(),projectSiteLinks(menu),13)
  assert.equal(published.published.shortcuts[0].id,service.id)
  assert.equal(published.published.shortcuts[0].href,service.href)
  assert.equal(resolve('shortcuts',service.id,menu).key,'key0')
  for(const unsafe of ['#profil-sekolah','/#arbitrary','//profil-sekolah','/#profil-sekolah?lang=ms','/staff#profil-sekolah']){
    assert.equal(publicShortcutPath(unsafe),undefined)
  }
})

test('duplicate paths, hidden rows, stale ids and reorder never redirect to a neighbouring record',()=>{
  const first={...sample,id:'one',key:'A'}
  const second={...sample,id:'two',key:'B'}
  const group={label:{ms:'Menu'},id:'parent',key:'P',children:[second,first]}
  const menu={...defaults,customNavigation:true,navigation:[group],customShortcuts:true,shortcuts:[second,first]}
  const target='menu-parent-one'
  assert.equal(resolve('navigation',target,menu).key,'A')
  assert.equal(resolve('shortcuts','shortcut-one',menu).key,'A')
  assert.equal(resolve('shortcuts','/kalendar',menu).kind,'missing')
  assert.equal(resolve('navigation','menu-one',menu).kind,'missing')
  assert.equal(resolve('navigation','calendar',menu).kind,'missing')
  for(const row of [{...group,hidden:true},{...group,children:[second]},{...group,children:[first,first]}]){
    assert.equal(resolve('navigation',target,{...menu,navigation:[row]}).kind,'missing')
  }
})
