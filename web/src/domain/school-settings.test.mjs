import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { boardFiles, originalBoard } from "./family.ts";
import { visibleAttachments } from "./family-media.ts";
import { activeOn, approvedLink, checkSchool, schoolDay, schoolDefaults, visibleEdition } from "./school-settings.ts";
import { findPublicStories } from "../lib/public/edition-search.ts";
import { EditionLinks } from "../components/public/EditionLinks.tsx";
import { PortalStories } from "../components/public/PortalStories.tsx";
import { SchoolSettingsProvider } from "../components/public/SchoolSettings.tsx";
import { accessFlags } from "../components/public/VisitorAccess.tsx";

const today = "2027-01-02";
const copy = ms => ({ms, en:"", ta:""});
const post = (id, overrides = {}) => ({
  id, category:"news", title:copy(id), body:copy("Body " + id), photos:[], pdf:"", date:today, until:"",
  ...overrides,
});
const release = board => visibleEdition(board, today, visibleAttachments);

test("Malaysia school dates cross at local midnight and are inclusive at both boundaries", () => {
  assert.equal(schoolDay(new Date("2027-01-01T15:59:59Z")), "2027-01-01");
  assert.equal(schoolDay(new Date("2027-01-01T16:00:00Z")), today);
  assert.equal(activeOn({starts:today, expires:today}, today), true);
  assert.equal(activeOn({starts:"2027-01-03"}, today), false);
  assert.equal(activeOn({expires:"2027-01-01"}, today), false);
});

test("only available slides, notices, stories, rail members and files enter guest output", () => {
  const settings = structuredClone(schoolDefaults);
  settings.message = copy("private-bulletin");
  settings.from = "2027-02-01";
  settings.rails.news.members = ["/khabar/private-staff", "/khabar/show", "/khabar/private-expired", "/aktiviti"];
  const board = {
    ...originalBoard, settings,
    slides:[{...originalBoard.slides[0], src:"private-art", starts:"2027-02-01"}],
    stories:[
      post("private-staff", {audience:"staff", photos:[{src:"private-staff-photo"}]}),
      post("private-expired", {expires:"2027-01-01"}),
      post("private-later", {starts:"2027-01-03", category:"notice"}),
      post("show", {starts:today, expires:today, pdf:"private-pdf", document:{audience:"staff",title:copy("private-doc")},
        photos:[{src:"private-image",consent:"pending"}, {src:"shown-image",consent:"approved"}]}),
    ],
  };
  const original = structuredClone(board);
  const out = release(board);
  assert.deepEqual(out.slides, originalBoard.slides);
  assert.deepEqual(out.stories.map(story => story.id), ["show"]);
  assert.deepEqual(out.settings.rails.news.members, ["/khabar/show","/aktiviti"]);
  assert.deepEqual([...boardFiles(out)], ["shown-image"]);
  assert.doesNotMatch(JSON.stringify(out), /private-|consent/);
  assert.deepEqual(board, original);
});

test("guest search matches translated text, bylines, tags and dates without exposing attachment metadata", () => {
  const board = release({...originalBoard, stories:[
    post("public",{byline:"Cikgu Lim", tags:"Sukan", body:{...copy("Hari"),ta:"விளையாட்டு"}, photos:[{src:"outside-index"}]}),
    post("future", {starts:"2031-01-01", byline:"Undisclosed"}),
    post("expired", {expires:"2026-12-31", tags:"Undisclosed"}),
  ]});
  const stories = [...board.stories, post("hidden", {audience:"staff", byline:"Undisclosed"})];
  for (const query of ["cikgu SUKAN", "lim விளையாட்டு", today]) {
    assert.deepEqual(findPublicStories(query, stories), [{href:"/khabar/public",title:copy("public"),date:today}]);
  }
  for (const query of ["", "Undisclosed", "outside-index", "hidden"]) assert.deepEqual(findPublicStories(query, stories), []);
});

test("school settings validate destinations, crest text and visible date ranges", () => {
  assert.equal(checkSchool(schoolDefaults), "");
  assert.equal(checkSchool({...schoolDefaults, from:"2027-03-01",through:today}), "dates");
  assert.equal(checkSchool({...schoolDefaults, crest:"crest.webp"}), "crest");
  assert.equal(checkSchool({...schoolDefaults, email:"invalid"}), "email");
  assert.equal(checkSchool({...schoolDefaults, phone:"letters"}), "phone");
  assert.equal(approvedLink("Map", "https://www.google.com/maps/place/example"), true);
  assert.equal(approvedLink("Facebook", "https://www.facebook.com/example"), true);
  assert.equal(approvedLink("Facebook", "https://example.org/example"), false);
  assert.equal(approvedLink("Map", "https://www.google.com/photos"), false);
  assert.deepEqual(accessFlags("lines larger guide invalid quiet stopped"), ["lines","larger","guide","quiet","stopped"]);
});

test("sectioned news belongs with gallery reports, and custom rows honour order, limit and motion settings", () => {
  const stories = [post("report",{section:"report"}),post("activity",{section:"activity"}),post("photos",{category:"gallery"}),post("news")];
  const settings = structuredClone(schoolDefaults);
  const render = (category,frame=false) => renderToStaticMarkup(
    h(SchoolSettingsProvider,{today,initial:settings,frame},h(EditionLinks.Provider,{value:{stories}},
      h(PortalStories,{category,locale:"en",title:"Fallback",stories:[{title:"Archive",href:"/archive",placementId:"art"}]}))),
  );
  const reports = render("gallery");
  assert.match(reports,/Achievement reports/);
  assert.match(reports,/\/khabar\/report/);
  assert.match(reports,/\/khabar\/activity/);
  assert.doesNotMatch(reports,/\/khabar\/news/);
  assert.doesNotMatch(render("news"),/\/khabar\/(report|activity|photos)/);
  settings.rails.gallery.members = ["/archive","/khabar/photos","/khabar/report"];
  settings.rails.gallery.limit = 2;
  settings.rails.gallery.heading.en = "Selected";
  const curated = render("gallery");
  assert.match(curated,/Selected/);
  assert.match(curated,/data-source-placement="art"/);
  assert.ok(curated.indexOf('href="/archive') < curated.indexOf('href="/khabar/photos'));
  assert.doesNotMatch(curated,/\/khabar\/report/);
  assert.match(curated,/aria-label="Pause"/);
  assert.doesNotMatch(render("gallery",true),/aria-label="Pause"/);
  settings.quiet = true;
  assert.doesNotMatch(render("gallery"),/aria-label="Pause"/);
});

test("unavailable post links disappear from banners and curated rails without inserting fallback stories", () => {
  const settings = structuredClone(schoolDefaults);
  settings.rails.news.members = ["/khabar/hidden"];
  settings.rails.news.href = "/khabar/hidden?lang=en";
  const board = release({
    settings, ...originalBoard,
    slides:[{...originalBoard.slides[0], href:"/khabar/hidden#news"}],
    stories:[post("hidden", {audience:"staff"}), post("other")],
  });
  assert.doesNotMatch(JSON.stringify(board), /hidden/);
  assert.equal(board.slides[0].href, "");
  assert.equal(board.settings.rails.news.href, "");
  assert.equal(board.settings.rails.news.curated, true);
  const html = renderToStaticMarkup(h(SchoolSettingsProvider, {today, initial:board.settings},
    h(EditionLinks.Provider, {value:{stories:board.stories}},
      h(PortalStories, {category:"news", locale:"en", title:"News", stories:[]}))));
  assert.equal(html, "");
});
