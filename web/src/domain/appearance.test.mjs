import assert from 'node:assert/strict'
import test from 'node:test'
import { activeScheme, choices, colourIssue, contrast, contrastPairs, defaultDesign, designVariables, isPalette, isScheme, paletteKeys, paletteNames, presets, recolour, resolveScheme, suggestedColour, validSchemes } from './appearance.ts'
import { checkSchool, ownerSettings, schoolDefaults, visibleEdition } from './school-settings.ts'
import { originalBoard } from './family.ts'
import { EditionError, validateBoard } from '../cms/family-input.ts'
import { proposal } from '../components/family/reconcile.ts'
import { publicationReview } from '../components/family/publicationReview.ts'

const board = changes => ({...originalBoard,settings:{...schoolDefaults,...changes}})
const custom = {...presets.burgundy,heading:'Georgia',gap:30,radius:20,size:18,bar:'#ffcc99'}
const copy = {name:'Festive',theme:'burgundy',appearance:custom}
const settings = {theme:'burgundy',appearance:custom,schemes:[copy]}

test('fifteen accessible presets, translated names, legacy and visitor selection',()=>{
  assert.deepEqual(paletteKeys,['johor','navy','green','burgundy','coastal','indigo','terracotta','rainforest','graphite',
    'orchid','sunflower','cherry','lagoon','cocoa','monochrome'])
  assert.equal(isPalette('__proto__'),false)
  for(const theme of paletteKeys) {
    const legacy=board({theme})
    assert.deepEqual(validateBoard(legacy,true),legacy)
    assert.equal(activeScheme(legacy.settings),presets[theme])
    assert.equal(activeScheme(settings,theme),presets[theme])
    assert.equal(colourIssue(presets[theme]),undefined)
    assert.ok(Object.values(contrastPairs(presets[theme])).every(value=>value>=4.5))
    for(const locale of ['ms','en','ta'])assert.ok(paletteNames[theme][locale])
  }
  assert.equal(activeScheme(settings,''),custom)
  assert.equal(activeScheme(settings,'bogus'),custom)
  assert.equal(contrast('#000000','#ffffff'),21)
})

test('existing drafts render the original defaults without rewriting stored schemes',()=>{
  const legacy={bar:'#0a354e',ink:'#092e43',link:'#00766e',accent:'#00877d',mist:'#f0f7f7',
    size:16,heading:'Manrope',gap:22,radius:10}
  assert.deepEqual(presets.navy,legacy)
  assert.equal(isScheme(legacy),true)
  assert.deepEqual(resolveScheme(legacy),{...defaultDesign,...legacy})
  assert.deepEqual(designVariables(legacy),designVariables({...defaultDesign,...legacy}))
  for(const key of Object.keys(legacy)) {
    const partial={...legacy}
    delete partial[key]
    assert.equal(isScheme(partial),false,key)
  }
  for(const [key,options] of Object.entries(choices)) {
    assert.ok(options.includes(defaultDesign[key]),key)
    for(const option of options) assert.equal(isScheme({...legacy,[key]:option}),true,key+'='+option)
  }
})

test('all design options round-trip through drafts, proposals, saved copies and published settings',()=>{
  const appearance={...custom,body:'Verdana',heading:'Palatino Linotype',tamil:'Nirmala UI',
    size:22,headingScale:140,weight:600,headingWeight:500,leading:2,tracking:.06,
    gap:40,radius:28,width:1520,layout:'information',cards:'accent',links:'underline'}
  const saved={...copy,appearance}
  const edited=board({theme:'burgundy',appearance,schemes:[saved]})
  const validated=validateBoard(JSON.parse(JSON.stringify(edited)),true)
  assert.deepEqual(validated,edited)
  const submitted=proposal(originalBoard,validated,board({quiet:true}),false)
  assert.deepEqual(submitted.settings.appearance,appearance)
  assert.deepEqual(submitted.settings.schemes,[saved])
  const published=visibleEdition(submitted,'2026-12-28',story=>story).settings
  assert.equal(Object.hasOwn(published,'schemes'),false)
  assert.deepEqual(activeScheme(published),appearance)
  assert.deepEqual(activeScheme(published,'green'),presets.green)
  const css=designVariables(activeScheme(published))
  assert.match(css['--scheme-body'],/School Nirmala.*School Tamil.*Verdana/)
  assert.match(css['--scheme-heading'],/School Tamil.*Palatino Linotype/)
  assert.equal(css['--scheme-size'],'1.375rem')
  assert.equal(css['--scheme-scale'],1.4)
  assert.equal(css['--scheme-tracking'],'0.06em')
  assert.equal(css['--scheme-width'],'1520px')
  const changed=recolour(appearance,'lagoon')
  assert.equal(changed.theme,'lagoon')
  assert.equal(changed.appearance.bar,presets.lagoon.bar)
  assert.deepEqual(designVariables(changed.appearance),css)
  assert.deepEqual(recolour(presets.navy,'monochrome'),{theme:'monochrome',appearance:undefined})
})

test('a named copy round-trips without sending staff-only schemes to visitors',()=>{
  const saved=validateBoard(board(settings),true)
  assert.deepEqual(saved,board(settings))
  const visible=visibleEdition(saved,'2026-12-28',story=>story)
  assert.ok(!Object.hasOwn(visible.settings,'schemes'))
  assert.deepEqual(visible.settings.appearance,custom)
  assert.deepEqual(saved.settings.schemes,[copy])
  assert.equal(validSchemes([copy,{...copy,name:'FESTIVE'}]),false)
  assert.equal(validSchemes([{...copy,name:'<style>'}]),false)
  assert.equal(validSchemes(Array.from({length:13},(_,i)=>({...copy,name:String(i)}))),false)
})

test('invalid values and arbitrary styles cannot enter drafts or the scheme library',()=>{
  for(const patch of [{ink:'red'},{bar:'url(x)'},{link:'#ffffff;'},{accent:'#FFF'},{mist:'white'},{css:'script'},
    {heading:'system-ui'},{heading:'url(x)'},{size:'18'},{gap:0},{radius:999},{size:14},{ink:null},
    {body:'url(https://example.com)'},{tamil:'serif'},{weight:900},{headingWeight:300},{leading:1.2},
    {headingScale:'140'},{tracking:-.01},{size:23},{width:10000},{layout:'hidden'},{links:false},
    {cards:null},{body:undefined},{constructor:'Manrope'},JSON.parse('{"__proto__":"Georgia"}')]){
    const appearance={...custom,...patch}
    assert.throws(()=>validateBoard(board({appearance})),EditionError)
    assert.throws(()=>validateBoard(board({schemes:[{...copy,appearance}]})),EditionError)
  }
  for(const theme of ['toString','black','',null])assert.throws(()=>validateBoard(board({theme})),EditionError)
})

test('weak text and links block review and publication until suggestions work on both surfaces',()=>{
  for(const patch of [{ink:'#ffffff'},{link:'#999999'},{mist:'#111111'},{mist:'#aaaaaa',ink:'#616161'}]){
    const appearance={...custom,...patch}, input=board({appearance})
    assert.deepEqual(validateBoard(input),input)
    assert.equal(checkSchool(input.settings),'theme')
    assert.throws(()=>validateBoard(input,true),EditionError)
    assert.equal(validSchemes([{...copy,appearance}]),false)
    for(const ui of ['ms','en','ta'])assert.equal(publicationReview(input,ui,ui).find(group=>group.tool==='theme').issues[0].field,'scheme-'+colourIssue(appearance))
    for(let i=0;i<3 && colourIssue(appearance);i++){
      const field=colourIssue(appearance)
      appearance[field]=suggestedColour(appearance,field)
    }
    assert.equal(colourIssue(appearance),undefined)
    assert.deepEqual(validateBoard(input,true),input)
  }
})

test('the teacher proposal protects all non-appearance settings and preserves newer unrelated changes',()=>{
  const mine=board(settings), latest=board({quiet:true,phone:'0312345678',counter:false})
  assert.deepEqual(ownerSettings(mine.settings),ownerSettings(undefined))
  for(const field of ['quiet','counter','phone','rails','message','crest','address','name','map','social']){
    assert.notDeepEqual(ownerSettings({...mine.settings,[field]:null}),ownerSettings(undefined))
  }
  const merged=proposal(originalBoard,mine,latest,false)
  assert.deepEqual(ownerSettings(merged.settings),ownerSettings(latest.settings))
  assert.deepEqual(merged.settings.appearance,custom)
  assert.deepEqual(merged.settings.schemes,[copy])
})
