import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'

const origin = process.env.SCHOOL_CALENDAR_TEST_ORIGIN
assert.ok(origin, 'Set SCHOOL_CALENDAR_TEST_ORIGIN to a fresh disposable school CMS fixture.')
const url = new URL(origin)
assert.equal(url.protocol, 'http:', 'Run against a disposable loopback fixture.')
assert.equal(url.hostname, '127.0.0.1', 'Run against a disposable loopback fixture.')
assert.equal(url.pathname, '/')
assert.equal(url.origin, origin)
assert.ok(url.port && !['3310', '3316', '3374'].includes(url.port), 'Use a dedicated disposable port.')

const timeout = 360_000
const fixtureTag = randomBytes(5).toString('hex')
const password = randomBytes(24).toString('hex')
const cms = '/api/school-content'
const title = {
  next: 'Synthetic next event ' + fixtureTag,
  finished: 'Synthetic finished event ' + fixtureTag,
  historic: 'Synthetic archive event ' + fixtureTag,
}
let sessionCookie

async function request(path, { auth = false, method = 'GET', data } = {}) {
  const headers = new Headers({ Origin: origin })
  if (auth) headers.set('Cookie', sessionCookie)
  if (data !== undefined) headers.set('Content-Type', 'application/json')
  try {
    return await fetch(origin + path, { method, headers, redirect: 'manual',
      body: data === undefined ? undefined : JSON.stringify(data), signal: AbortSignal.timeout(timeout) })
  } catch (error) {
    throw new Error(method + ' ' + path + ' did not complete: ' + error.message, { cause: error })
  }
}

async function json(path, options, expected = 200) {
  const response = await request(path, options)
  assert.equal(response.status, expected, methodResult(path, options, response.status))
  return response.json()
}

function methodResult(path, options, status) {
  return (options?.method ?? 'GET') + ' ' + path + ' returned ' + status
}

async function html(path, auth = false) {
  const response = await request(path, { auth })
  assert.equal(response.status, 200, path)
  return response.text()
}

function localDayOffset(days) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
  })
  const parts = Object.fromEntries(formatter.formatToParts(Date.now() + days * 86_400_000).map(({ type, value }) => [type, value]))
  return parts.year + '-' + parts.month + '-' + parts.day
}

const registrationPath = '/api/school-staff/first-register'
const registration = await request(registrationPath, { method: 'POST', data: {
  email: 'calendar-fixture-' + fixtureTag + '@example.invalid',
  password,
} })
assert.equal(registration.status, 200, methodResult(registrationPath, { method: 'POST' }, registration.status))
const cookie = registration.headers.getSetCookie().find((value) => value.startsWith('vasu-school-token='))
assert.ok(cookie?.split(';').some((attribute) => attribute.trim().toLowerCase() === 'httponly'),
  'First registration must set an HttpOnly session cookie.')
sessionCookie = cookie.split(';', 1)[0]
assert.equal((await registration.json()).user.role, 'owner')

async function createDraft(name, event) {
  const slug = '/kalendar/fixture-' + name + '-' + fixtureTag
  const draft = await json(cms + '?draft=true&depth=0', { auth: true, method: 'POST', data: {
    name: title[name], kind: 'event', title: { ms: title[name], ta: title[name] },
    pathname: slug, event, _status: 'draft',
  } }, 201)
  return { id: draft.doc.id, slug }
}

async function workflow(id, action) {
  const path = cms + '/' + id + '/workflow'
  const { revisionId } = await json(path, { auth: true })
  return json(path, { auth: true, method: 'POST', data: { action, expectedRevision: revisionId } })
}

const upcomingDay = localDayOffset(7)
const finishedDay = localDayOffset(-7)
const draft = await createDraft('next', {
  timing: 'all-day', startsOn: upcomingDay, venue: { ta: 'சோதனை அரங்கம்' },
})
const previewPath = '/staff/preview/' + draft.id + '/frame?lang=ta'
const anonymousPreview = await request(previewPath)
assert.ok([200, 302, 303, 307, 308, 401, 403, 404].includes(anonymousPreview.status))
assert.ok(!(await anonymousPreview.text()).includes(title.next), 'Anonymous preview exposes no draft text.')

const draftPreview = await html(previewPath, true)
assert.ok(draftPreview.includes(title.next), 'The authenticated preview can show the saved draft.')
assert.match(draftPreview, new RegExp('<time dateTime="' + upcomingDay + '"', 'i'))
assert.match(draftPreview, /<span lang="ta">சோதனை அரங்கம்<\/span>/u)
assert.ok(!(await html('/kalendar')).includes(title.next), 'The released calendar excludes an unpublished draft.')
assert.ok(!(await html('/carian?q=' + encodeURIComponent(title.next))).includes(draft.slug), 'Public search excludes the draft.')

assert.equal((await workflow(draft.id, 'publish')).status, 'published')
const finished = await createDraft('finished', {
  timing: 'timed', startsLocal: finishedDay + ' 08:00', endsLocal: finishedDay + ' 09:00',
})
assert.equal((await workflow(finished.id, 'publish')).status, 'published')
const historical = await createDraft('historic', { timing: 'historical', precision: 'year', year: 2019 })
assert.equal((await workflow(historical.id, 'publish')).status, 'published')

const listing = await html('/kalendar')
const upcomingHeading = listing.indexOf('Akan datang atau sedang berlangsung')
const pastHeading = listing.indexOf('Acara dan aktiviti terdahulu')
const incompleteHeading = listing.indexOf('Tarikh belum lengkap')
const scheduledLink = listing.indexOf('href="' + draft.slug + '"')
const finishedLink = listing.indexOf('href="' + finished.slug + '"')
const historicalLink = listing.indexOf('href="' + historical.slug + '"')
assert(upcomingHeading >= 0 && scheduledLink > upcomingHeading && scheduledLink < pastHeading)
assert(finishedLink > pastHeading && finishedLink < incompleteHeading)
assert(historicalLink > incompleteHeading)
assert.match(listing, /<time dateTime="2019">2019<\/time>/i)
assert.ok((await html('/carian?q=' + encodeURIComponent(title.next))).includes('href="' + draft.slug + '"'))

const live = await html(draft.slug + '?lang=ta')
assert.ok(live.includes(title.next))
const sharedDetails = /<div class="school-event-details">[\s\S]*?<\/div>/
assert.ok(draftPreview.match(sharedDetails), 'The event details renderer appears in the authenticated preview.')
assert.equal(live.match(sharedDetails)?.[0], draftPreview.match(sharedDetails)?.[0], 'Calendar detail markup matches the authorized preview.')

assert.equal((await workflow(draft.id, 'unpublish')).status, 'draft')
const withdrawnRoute = await request(draft.slug)
const withdrawnMarkup = await withdrawnRoute.text()
assert.ok(withdrawnRoute.status === 404 || /NEXT_HTTP_ERROR_FALLBACK;404|This page could not be found\./.test(withdrawnMarkup))
assert.ok(!withdrawnMarkup.includes(title.next), 'The withdrawn public detail reveals no event.')
assert.ok(!(await html('/kalendar')).includes('href="' + draft.slug + '"'), 'Withdrawal removes the calendar link.')
assert.ok(!(await html('/carian?q=' + encodeURIComponent(title.next))).includes(draft.slug), 'Withdrawal removes the search entry.')
assert.ok((await html('/kalendar')).includes('href="' + finished.slug + '"'), 'Independent past events remain listed.')

console.log('Calendar HTTP smoke passed with draft privacy, authorized preview, publication, historical precision, expiry and withdrawal.')
