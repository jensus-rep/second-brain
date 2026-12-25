import test from "node:test";
import assert from "node:assert/strict";
import { mergeTimeline } from "../lib/brain/content-blocks.ts";
import { findGlossaryTerms, linkGlossaryTerms } from "../lib/brain/glossary.ts";
import { compareSlices, contemporaries, formatEvent, formatSlice, formatSpan, historyOf, isMain, regionChapters, sameTime, worldChapters } from "../lib/brain/history.ts";

const image = alt => `![${alt}](/api/media/00000000-0000-0000-0000-000000000001)\n\nText`;
const fence = data => "```zeitstrahl\n" + JSON.stringify(data) + "\n```";
const note = (id, title, content, terms) => ({ id, title, content, terms, topicId: "t", archived: false, summary: "", tags: [], relatedIds: [], favorite: false, createdAt: "", updatedAt: "" });
const notes = [
  note("west", "Westen", fence({ regionen: [{ id: "west", name: "Westen" }], epochen: [{ von: -500, bis: 476, name: "Antike" }, { von: 330, bis: 1453, name: "Byzanz" }, { von: 476, bis: 1500, name: "Mittelalter" }, { von: 1600, bis: 1700, name: "Barock" }], ereignisse: [
    { jahr: -44, rang: 1, art: "politik", titel: "Iden des März" }, { jahr: 400, art: "kultur", titel: "Spätantike Stadt" }, { jahr: 1347, bis: 1351, rang: 1, art: "handel", titel: "Schwarzer Tod", notiz: "pest" },
    { jahr: 1361, rang: 3, art: "handel", titel: "Zweite Pestwelle", notiz: "pest" }, { jahr: 1320, bis: 1384, rang: 3, art: "kultur", titel: "Anna Beispiel", notiz: "anna" }, { jahr: 1550, art: "wissen", titel: "Zwischenzeit" }] })),
  note("ost", "Osten", fence({ regionen: [{ id: "ost", name: "Osten" }], ereignisse: [{ jahr: 1332, bis: 1406, rang: 3, art: "kultur", titel: "Bao Muster", notiz: "bao" }, { jahr: 1368, rang: 1, art: "politik", titel: "Beginn der Ming" }, { jahr: 1900, art: "politik", titel: "Aufstand" }] })),
  note("pest", "Schwarzer Tod: Die Pest", image("Hafen")), note("anna", "Anna Beispiel: Denkerin", image("Porträt: Anna Beispiel"), ["Beispiel"]), note("bao", "Bao Muster", image("Porträt: Bao Muster")),
];
const history = historyOf(mergeTimeline(notes), notes), find = title => history.moments.find(item => item.event.title === title), names = items => items.map(item => item.event.title);

test("one event stands for an entry and carries its picture", () => {
  assert.equal(find("Schwarzer Tod").lead, true);
  assert.equal(find("Zweite Pestwelle").lead, false);
  assert.equal(find("Zweite Pestwelle").note.id, "pest");
  assert.equal(find("Anna Beispiel").portrait, true);
  assert.equal(find("Schwarzer Tod").portrait, false);
  assert.equal(find("Iden des März").note, undefined);
});

test("names of entries and events in a text lead to the timeline", () => {
  const targets = text => findGlossaryTerms(text, history.glossary).map(match => history.moments[history.eventFor(match.noteId)].event.title);
  assert.deepEqual(targets("Nach dem Schwarzen Tod las Beispiel über den Beginn der Ming."), ["Anna Beispiel", "Beginn der Ming"]);
  assert.deepEqual(targets("Schwarzer Tod"), ["Schwarzer Tod"]);
  assert.equal(history.eventFor("west"), undefined);
});

test("terms can be linked again in every section", () => {
  const tree = () => ({ type: "root", children: [{ type: "text", value: "Beispiel und Beispiel" }, { type: "element", tagName: "h2", children: [{ type: "text", value: "Später" }] }, { type: "text", value: "Beispiel" }] });
  const count = (...options) => { const root = tree(); linkGlossaryTerms(root, history.glossary, ...options); return root.children.filter(child => child.tagName === "glossary-term").length; };
  assert.equal(count(null), 1);
  assert.equal(count(null, true), 2);
});

test("a region runs along its epochs, also through empty ones and gaps", () => {
  const chapters = regionChapters(history.moments, history.timeline.periods, "west");
  assert.deepEqual(chapters.map(chapter => [chapter.title, names(chapter.moments)]), [
    ["Antike", ["Iden des März"]], ["Byzanz", ["Spätantike Stadt"]], ["Mittelalter", ["Anna Beispiel", "Schwarzer Tod", "Zweite Pestwelle"]], ["Übergang", ["Zwischenzeit"]], ["Barock", []]]);
  assert.deepEqual(chapters[1].beside, ["Antike"]);
  assert.deepEqual(chapters[2].beside, ["Byzanz"]);
  assert.equal(chapters.flatMap(chapter => chapter.moments).length, 6);
});

test("the world view keeps every event and starts with the main ones", () => {
  const chapters = worldChapters(history.moments);
  assert.equal(chapters.flatMap(chapter => chapter.moments).length, history.moments.length);
  assert.deepEqual(names(chapters.find(chapter => chapter.title === "1300 bis 1700").moments.filter(isMain)), ["Anna Beispiel", "Bao Muster", "Schwarzer Tod", "Beginn der Ming"]);
});

test("a comparison holds each event once, in order and on its side", () => {
  const slices = compareSlices(history.moments, ["west", "ost"]);
  assert.equal(slices.flatMap(slice => slice.sides.flat()).length, history.moments.length);
  for (const slice of slices) for (const [index, side] of slice.sides.entries()) for (const { event } of side) {
    assert.equal(event.lane, ["west", "ost"][index]);
    assert.ok(event.year >= slice.from && event.year < slice.to);
  }
  assert.deepEqual(slices.map(slice => slice.from), slices.map(slice => slice.from).toSorted((a, b) => a - b));
  const busy = Array.from({ length: 20 }, (_, index) => ({ event: { lane: "west", year: 1900 + index, rank: 2 } }));
  assert.deepEqual(compareSlices(busy, ["west", "ost"]).map(formatSlice), ["1900–1910", "1910–1920"]);
});

test("people and events of the same time are found across regions", () => {
  assert.deepEqual(names(contemporaries(history, find("Anna Beispiel"))), ["Bao Muster"]);
  assert.deepEqual(names(sameTime(history, find("Schwarzer Tod"))), ["Beginn der Ming"]);
});

test("years read naturally", () => {
  assert.equal(formatSpan(-384, -322), "384–322 v. Chr.");
  assert.equal(formatSpan(-27, 476), "27 v. Chr. – 476 n. Chr.");
  assert.equal(formatSpan(121, 180), "121–180 n. Chr.");
  assert.equal(formatSpan(1991, 2030), "1991 bis heute");
  assert.equal(formatEvent({ year: 1400, end: 1550, approx: true }), "ca. 1400–1550");
  assert.equal(formatSlice({ from: -100, to: 0 }), "100 v. Chr. bis 0");
});
