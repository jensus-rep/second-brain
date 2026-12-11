import test from "node:test";
import assert from "node:assert/strict";
import { areaChain, areaTimeline, blockKind, decisionState, fencedBlocks, parseBlock, splitSources, termOrigins } from "../lib/brain/content-blocks.ts";

const chain = { begriffe: [{ name: "Frage", typ: "konstrukt", text: "Roter Faden" }], stationen: [
  { id: "1", titel: "Fragen", thema: "sub", ergebnis: ["Frage"] },
  { id: "2", titel: "Messen", eingabe: ["Frage"], wege: [{ id: "2.1", titel: "Zählen", ergebnis: ["Daten"] }] },
] };
const fence = (kind, data) => "```" + kind + "\n" + JSON.stringify(data, null, 1) + "\n```";
const note = (id, topicId, content, archived = false) => ({ id, topicId, content, archived, title: id, summary: "", tags: [], relatedIds: [], favorite: false, createdAt: "", updatedAt: "" });
const topics = [{ id: "root", title: "Gebiet", parentId: null }, { id: "sub", title: "Ordner", parentId: "root" }, { id: "other", title: "Anderes", parentId: null }];

test("only known block languages become learning forms", () => {
  assert.equal(blockKind("language-kette"), "kette");
  assert.equal(blockKind("hljs language-simulation"), "simulation");
  for (const name of ["language-js", "language-mermaid", "language-toString", "", undefined]) assert.equal(blockKind(name), null);
});

test("a broken block reports an error instead of throwing", () => {
  assert.equal(parseBlock("kette", "{").ok, false);
  assert.equal(parseBlock("kette", '{"stationen":[]}').ok, false);
  assert.equal(parseBlock("kette", JSON.stringify({ stationen: [{ id: "1", titel: "a" }, { id: "1", titel: "b" }] })).ok, false);
  assert.equal(parseBlock("zuordnen", JSON.stringify({ spalten: ["a"], zeilen: [{ titel: "z" }], karten: [{ text: "x", zeile: 0, spalte: 0 }, { text: "y", zeile: 3, spalte: 0 }] })).ok, false);
  assert.equal(parseBlock("satzbau", JSON.stringify({ klassen: [{ id: "a", titel: "A" }], woerter: { ja: "a" }, saetze: [{ frage: "f", satz: ["ja", "nein"] }] })).ok, false);
  assert.equal(parseBlock("entscheidung", JSON.stringify({ fragen: [{ id: "q", text: "?", antworten: [{ id: "j", text: "ja" }, { id: "n", text: "nein" }] }], ergebnisse: [{ titel: "a", wenn: { q: "j" } }, { titel: "b", wenn: { q: "x" } }] })).ok, false);
  assert.equal(parseBlock("simulation", '{"art":"zielscheibe"}').ok, true);
});

test("fences inside longer fences and unclosed fences are not blocks", () => {
  assert.deepEqual(fencedBlocks("a\n```kette\n{}\n```\nb\n```js\nx\n```", "kette"), ["{}"]);
  assert.deepEqual(fencedBlocks("````md\n```kette\n{}\n```\n````", "kette"), []);
  assert.deepEqual(fencedBlocks("```kette\n{}", "kette"), []);
});

test("a Gebiet finds its chain, preferring its own entry note", () => {
  const inner = note("inner", "sub", fence("kette", { ...chain, stationen: [{ ...chain.stationen[0], titel: "Innen" }] }));
  const own = note("own", "root", "Text\n\n" + fence("kette", chain));
  assert.equal(areaChain([inner, own], topics, "root").noteId, "own");
  assert.equal(areaChain([inner, { ...own, archived: true }], topics, "root").noteId, "inner");
  assert.equal(areaChain([inner, own], topics, "other"), null);
  // A chain without folders explains one entry; it does not describe the Gebiet.
  assert.equal(areaChain([note("x", "root", fence("kette", { stationen: [{ id: "1", titel: "Objektivität" }] }))], topics, "root"), null);
});

test("inputs point back to the station that produces them, also inside parallel paths", () => {
  const origins = termOrigins(parseBlock("kette", JSON.stringify(chain)).data);
  assert.equal(origins.get("Frage"), "1");
  assert.equal(origins.get("Daten"), "2");
});

test("sources are folded only at the end of a note", () => {
  assert.deepEqual(splitSources("## Verstehen\n\nText\n\n## Quellen\n\n- Buch"), { body: "## Verstehen\n\nText", sources: "- Buch" });
  for (const content of ["## Quellen\n\n- Buch\n\n## Verstehen\n\nText", "Text", "## A\n\n```md\n## Quellen\n```", "## Quellen\n\nNur Quellen"]) assert.deepEqual(splitSources(content), { body: content, sources: "" });
});

test("a decision drops answers to questions that no longer apply", () => {
  const { data } = parseBlock("entscheidung", JSON.stringify({ fragen: [
    { id: "n", text: "?", antworten: [{ id: "1", text: "eine" }, { id: "2", text: "zwei" }] },
    { id: "v", text: "?", wenn: { n: "2" }, antworten: [{ id: "j", text: "ja" }, { id: "x", text: "nein" }] },
  ], ergebnisse: [{ titel: "A", wenn: { n: "1" } }, { titel: "B", wenn: { n: "2", v: "j" } }, { titel: "C", wenn: { n: "2", v: "x" } }] }));
  assert.deepEqual(decisionState(data, {}).possible, [true, true, true]);
  assert.equal(decisionState(data, { n: "2", v: "j" }).decided, true);
  const changed = decisionState(data, { n: "1", v: "j" });
  assert.deepEqual(changed.answers, { n: "1" });
  assert.deepEqual(changed.possible, [true, false, false]);
});

test("timeline blocks of a Gebiet merge into lanes, epochs on tracks and bridges between known regions", () => {
  const region = (id, name, extra = {}) => ({ regionen: [{ id, name, ...extra }], epochen: [{ von: -500, bis: 100, name: "Früh" }, { von: 0, bis: 400, name: "Überlappt" }], ereignisse: [{ jahr: 10, art: "politik", titel: `Ereignis ${id}` }] });
  const fenceTimeline = data => fence("zeitstrahl", data);
  const notes = [
    note("east", "sub", fenceTimeline(region("ost", "Osten"))),
    note("part", "sub", fenceTimeline(region("insel", "Insel", { teil_von: "ost" }))),
    note("west", "sub", fenceTimeline(region("west", "Westen"))),
    note("entry", "root", fenceTimeline({ reihenfolge: ["west", "ost"], verbindungen: [{ titel: "Weg", stationen: [{ region: "west", jahr: 1 }, { region: "ost", jahr: 50 }] }, { titel: "Ins Leere", stationen: [{ region: "west", jahr: 1 }, { region: "mond", jahr: 2 }] }] })),
  ];
  const timeline = areaTimeline(notes, topics, "root");
  assert.deepEqual(timeline.lanes.map(lane => lane.id), ["west", "ost", "insel"]);
  assert.equal(timeline.lanes.find(lane => lane.id === "insel").noteId, "part");
  assert.equal(timeline.tracks.ost, 2, "overlapping epochs need a second track");
  assert.deepEqual(timeline.bridges.map(bridge => bridge.title), ["Weg"]);
  assert.equal(timeline.events.find(event => event.lane === "west").noteId, "west");
  assert.equal(areaTimeline(notes, topics, "other"), null);
});

test("a timeline block rejects unknown regions and reversed epochs", () => {
  assert.equal(parseBlock("zeitstrahl", JSON.stringify({ regionen: [{ id: "a", name: "A" }], epochen: [{ region: "b", von: 1, bis: 2, name: "x" }] })).ok, false);
  assert.equal(parseBlock("zeitstrahl", JSON.stringify({ regionen: [{ id: "a", name: "A" }], epochen: [{ von: 5, bis: 2, name: "x" }] })).ok, false);
  assert.equal(parseBlock("zeitstrahl", JSON.stringify({})).ok, false);
  assert.equal(parseBlock("zeitstrahl", JSON.stringify({ regionen: [{ id: "a", name: "A" }], ereignisse: [{ jahr: -44, art: "politik", titel: "Iden" }] })).ok, true);
});
