import assert from 'node:assert/strict'
import test from 'node:test'
import { releasedNoticeKeys, resolveField, sourcePath } from './directSelection.ts'

const board={
  stories:[
    {id:'first',title:{ms:'Same'},photos:[{id:'a',src:'same'},{id:'b',src:'same'}],pdf:'file.pdf'},
    {id:'second',title:{ms:'Same'},photos:[{id:'c',src:'same'}]},
  ],
  slides:[{id:'welcome',mobile:'mobile.webp'}],
}
const story={selection:{kind:'story',id:'first'}}
const pages=[{id:9,path:'/',kind:'home'},{id:22,path:'/school',kind:'page'}]
const resolve=(route,field,placement,owner=true)=>resolveField(route,{field,lang:'ta',placement},board,owner)

test('Each post field resolves separately even when two posts share a title',()=>{
  for(const field of ['title','body','date','audience','category','pdf']) {
    assert.deepEqual(resolve(story,field,undefined,false),{control:field,scope:'post'})
  }
  assert.deepEqual(resolve(story,'photo','b'),{control:'photo-b',scope:'photo'})
  assert.equal(resolve(story,'photo','c').reason,'missing')
  assert.equal(resolve(story,'photo').reason,'missing')
  assert.equal(resolve({selection:{kind:'story',id:'removed'}},'date').reason,'missing')
  assert.equal(resolve({selection:{kind:'story',id:'second'}},'pdf').reason,'missing')
  const repeated={...board,stories:[board.stories[0],board.stories[0]]}
  assert.equal(resolveField(story,{field:'title'},repeated,true).reason,'missing')
})

test('Owner-only shared and banner controls reject unsupported or restricted fields',()=>{
  for(const [tool,field,control] of [
    ['identity','name','name'],['identity','crest','crest'],['contact','address','address'],
    ['contact','social:Instagram','Instagram'],['homeDetails','featuredTitle','featuredTitle'],
    ['news','heading','heading'],['bulletin','message','message'],['theme','counter','counter'],
  ]) {
    assert.equal(resolve({tool},field).control,control)
    assert.equal(resolve({tool},field,undefined,false).reason,'restricted')
  }
  assert.equal(resolve({tool:'homeDetails'},'motto').scope,'shared')
  assert.equal(resolve({tool:'homeDetails'},'featuredTitle').scope,'home')
  assert.equal(resolve({tool:'contact'},'social:__proto__').reason,'missing')
  assert.equal(resolve({tool:'contact'},'privacy').reason,'missing')
  assert.equal(resolve({},'privacy').reason,'fixed')
  const banner={selection:{kind:'slide',id:'welcome'}}
  assert.equal(resolve(banner,'image').control,'src')
  assert.equal(resolve(banner,'caption').control,'caption')
  assert.equal(resolve(banner,'mobile').control,'mobile')
  assert.equal(resolve(banner,'image',undefined,false).reason,'restricted')
})

test('Published keys never follow draft display order, replacement text or a deleted row',()=>{
  const keys=releasedNoticeKeys([{id:'alpha'},{id:'beta'}],[],[{id:'beta'},{id:'new'}])
  assert.deepEqual(keys,{'pengumuman-1':'alpha','pengumuman-2':'beta'})
  const path=(notice,field)=>sourcePath({tool:'notices',notice,field},pages,keys,true)
  assert.equal(path('pengumuman-1','title'),'/staff?id=9&field=notice%3Aalpha')
  assert.equal(path('pengumuman-2','date'),'/staff?id=9&field=notice-date%3Abeta')
  assert.equal(path('pengumuman-3','title'),undefined)
  assert.equal(path('toString','title'),undefined)
})

test('Mounted announcements bridge only an unambiguous first save of the same content',()=>{
  const a={id:'mount-a',title:{ms:'Same'},year:2025}
  const b={...a,id:'mount-b',year:2026}
  const draft=[{...b,id:'second'},{...a,id:'first'}]
  assert.deepEqual(releasedNoticeKeys([],[a,b],draft),{'mount-a':'first','mount-b':'second'})
  assert.deepEqual(releasedNoticeKeys([],[a,b],[...draft,{...b,id:'copy'}]),{'mount-a':'first'})
  assert.deepEqual(releasedNoticeKeys([],[a,{...a,id:'copy'}],draft),{})
  assert.deepEqual(releasedNoticeKeys([],[a],[{...a,id:'new',href:'/different'}]),{})
  assert.deepEqual(releasedNoticeKeys([],[a],[]),{'mount-a':'mount-a'})
})

test('Cross-editor links carry the permitted page, source and placement, never the first image by default',()=>{
  for(const [field,reference] of [['title','title'],['date','date'],['photo','photo:xyz'],['archive','archive:text:xyz'],['section','source:xyz'],['caption','archive:caption:xyz'],['block','section:xyz']]) {
    const path=sourcePath({tool:'source',path:'/school',field,placement:'xyz'},pages,{},true)
    assert.equal(path,'/staff?id=22&field='+encodeURIComponent(reference))
  }
  assert.equal(sourcePath({tool:'source',path:'/school',field:'photo'},pages,{},true),undefined)
  assert.equal(sourcePath({tool:'source',path:'/hidden',field:'title'},pages,{},true),undefined)
  const menu={tool:'navigation',field:'shortcut',path:'/calendar?day=2&year=2026'}
  assert.equal(sourcePath(menu,pages,{},false),undefined)
  assert.equal(sourcePath(menu,pages,{},true),'/staff/site-links?surface=shortcuts&link=%2Fcalendar%3Fday%3D2%26year%3D2026')
})
