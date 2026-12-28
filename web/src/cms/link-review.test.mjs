import assert from 'node:assert/strict'
import test from 'node:test'
import { publicSample, localize } from '../lib/public/content.ts'
import { linkContext } from '../app/(staff)/staff/site-links/link-context.ts'
import { editableLinks, omittedLinks, proposedLinks, publishedMenuCopy } from '../app/(staff)/staff/site-links/link-review.ts'
import { projectSiteLinks } from './link-options.ts'
import { SchoolSiteLinks } from './site-links.ts'

const one = { label:{ms:'Ujian',en:'Trial',ta:'சோதனை'}, href:'/kalendar/' }
const draft = { customNavigation:true, navigation:[one], customShortcuts:false, shortcuts:[] }
const baseline = linkContext(publicSample, [], new Map(), {}, 27)
const paths = items => items.map(item=>item.href)

test('standard navigation and services use the actual portal groups, anchors and deduplication',()=>{
  const {navigation,shortcuts}=baseline.defaults
  assert.deepEqual(paths(navigation),['/',undefined,'/aktiviti','/panitia','/pibg','/galeri','/pengumuman'])
  assert.deepEqual(paths(navigation[1].children),['/sejarah','/ekosistem','/direktori','/kalendar'])
  assert.deepEqual(paths(shortcuts),['#profil-sekolah','/kalendar','/panitia','/pibg','/galeri','/direktori'])
  assert.equal(localize(navigation[4].label,'ta').text,'பெ.ஆ.ச.')
  assert.deepEqual(paths(editableLinks(shortcuts)),paths(shortcuts).slice(1))
  assert.equal(editableLinks(navigation)[1].id,undefined)
  assert.deepEqual(omittedLinks(navigation,editableLinks(navigation)),[])
})

test('single-link drafts warn for every missing nested destination, independent of services',()=>{
  const proposal=proposedLinks(draft,baseline)
  assert.deepEqual(paths(proposal.navigation),['/kalendar'])
  assert.deepEqual(['ms','en','ta'].map(locale=>localize(proposal.navigation[0].label,locale).text),['Ujian','Trial','சோதனை'])
  assert.deepEqual(paths(omittedLinks(baseline.published.navigation,proposal.navigation)),
    ['/','/sejarah','/ekosistem','/direktori','/aktiviti','/panitia','/pibg','/galeri','/pengumuman'])
  assert.deepEqual(omittedLinks(baseline.published.shortcuts,proposal.shortcuts),[])
})

test('restoring a standard menu only deactivates the override, preserving custom links and services',()=>{
  const edited={...draft,customShortcuts:true,shortcuts:[one]}
  const ctx=linkContext(publicSample,[],new Map(),projectSiteLinks(edited),28)
  assert.deepEqual(paths(ctx.published.navigation),['/kalendar'])
  const restored={...edited,customNavigation:false}
  const proposal=proposedLinks(restored,ctx)
  assert.deepEqual(proposal.navigation,baseline.defaults.navigation)
  assert.deepEqual(paths(proposal.shortcuts),['/kalendar'])
  assert.deepEqual(proposedLinks({...restored,customNavigation:true},ctx).navigation,ctx.published.navigation)
  assert.deepEqual(proposedLinks({...restored,customShortcuts:false},ctx),ctx.defaults)
  assert.deepEqual(paths(omittedLinks(ctx.published.shortcuts,[])),['/kalendar'])
})

test('hidden submenus, unpublished paths, withdrawn targets and empty custom lists stay out of the proposal',()=>{
  const routes=new Map([['/kalendar',{state:'withdrawn'}],['/panitia',{state:'published',content:{hideFromNavigation:true}}]])
  const ctx=linkContext(publicSample,[],routes,{},29)
  const hidden={...one,href:'/sejarah',hidden:true,children:[{...one,href:'/pibg'}]}
  const items=[one,hidden,{...one,href:'/unpublished'},{...one,href:'/panitia'}]
  const proposal=proposedLinks({...draft,navigation:items,customShortcuts:true,shortcuts:items},ctx)
  assert.deepEqual(proposal.navigation,[])
  assert.deepEqual(paths(proposal.shortcuts),['/panitia'])
  assert.deepEqual(proposedLinks({...draft,navigation:[],customShortcuts:true},ctx),{navigation:[],shortcuts:[]})
  assert.deepEqual(paths(omittedLinks([one,one],[one])),[one.href])
})

test('copying the current menu recovers eight missing destinations, preserving service edits and the original proposal',()=>{
  const activity={...one,href:'/aktiviti'}
  const custom=[{label:{ms:'Sekolah'},children:[one,{...one,href:'/direktori',newTab:true}]},activity,
    ...['/','/panitia','/pibg','/sejarah','/pengumuman','/ekosistem'].map(href=>({...one,href}))]
  const ctx=linkContext(publicSample,[],new Map(),projectSiteLinks({...draft,navigation:custom}),41)
  const proposal={...draft,navigation:[activity],customShortcuts:true,shortcuts:[one]}
  const before=structuredClone(proposal)
  const copied={...proposal,navigation:publishedMenuCopy(ctx.published.navigation,ctx)}
  const lost=value=>omittedLinks(ctx.published.navigation,proposedLinks(value,ctx).navigation).length
  assert.equal(lost(proposal),8)
  assert.equal(lost(copied),0)
  assert.equal(copied.navigation[0].children[1].newTab,true)
  assert.deepEqual(copied.navigation[0].children[1].label,one.label)
  assert.deepEqual(proposedLinks(copied,ctx).shortcuts,proposedLinks(proposal,ctx).shortcuts)
  assert.deepEqual(proposal,before)
  assert.deepEqual(omittedLinks(baseline.published.navigation,publishedMenuCopy(baseline.published.navigation,baseline)),[])
  assert.equal(publishedMenuCopy([{...one,href:'#not-editable'}],ctx),undefined)
})

test('the owner workflow rejects missing confirmation, stale releases and conflicting revisions before any write',async()=>{
  const post=SchoolSiteLinks.endpoints.find(endpoint=>endpoint.method==='post').handler
  const user={collection:'school-staff',id:1,active:true,role:'owner'}
  const body={action:'publish',publicRevision:27,confirmed:true}
  let writes=0,rollbacks=0
  const payload={
    db:{beginTransaction:async()=>1,rollbackTransaction:async()=>{rollbacks++},sessions:{1:{db:{execute:async()=>{}}}}},
    findGlobalVersions:async()=>({docs:[{id:8,version:draft}]}),
    find:async()=>({docs:[{id:1,revision:27}]}),
    updateGlobal:async()=>{writes++},
  }
  function publish(input,revision=8,role='owner'){
    return post({user:{...user,role},context:{},payload,json:async()=>input,headers:new Headers({'If-Match':'"'+revision+'"'})})
  }
  await assert.rejects(publish(body,8,'publisher'),{status:403})
  await assert.rejects(publish(body,7),{status:412})
  await assert.rejects(publish({...body,confirmed:false}),{status:428})
  await assert.rejects(publish({...body,publicRevision:undefined}),{status:428})
  await assert.rejects(publish({...body,publicRevision:26}),{status:412})
  assert.equal(rollbacks,4)
  assert.equal(writes,0)
})
