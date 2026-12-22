import test from "node:test";
import assert from "node:assert/strict";
import { checkTyping, exerciseFor, formatVocabulary, markMissing, parseVocabulary } from "../lib/brain/vocabulary.ts";
import { answerParts } from "../lib/brain/answer-parts.ts";

const water = { sprache: "fr", satz: "Je voudrais de l’eau, s’il vous plaît.", situation: "Du bestellst höflich", woerter: [["Je voudrais", "ich möchte"]] };

test("a language card survives formatting and parsing", () => {
  assert.deepEqual(parseVocabulary(formatVocabulary(water)), water);
  assert.deepEqual(parseVocabulary(formatVocabulary({ ...water, hinweis: "  ", auch: [] })), water);
});
test("ordinary answers and damaged blocks are no language cards", () => {
  assert.equal(parseVocabulary("Permisi. — Entschuldigung."), null);
  assert.equal(parseVocabulary("```vokabel\n{ kaputt\n```"), null);
  assert.equal(parseVocabulary('```vokabel\n{"sprache":"xx","satz":"a"}\n```'), null);
  assert.equal(parseVocabulary(formatVocabulary(water) + "\n\nText danach"), null);
});
test("the exercise gets harder with the interval", () => {
  assert.deepEqual([0, 1, 3, 7].map(intervalDays => exerciseFor({ intervalDays, reviews: 5 })), ["verstehen", "sprechen", "hoeren", "schreiben"]);
  assert.equal(new Set([0, 1, 2, 3].map(reviews => exerciseFor({ intervalDays: 30, reviews }))).size, 4);
});
test("typing ignores case, punctuation and apostrophe style", () => {
  assert.equal(checkTyping(water, "  "), null);
  assert.equal(checkTyping(water, "je voudrais de l'eau s'il vous plaît").verdict, "exact");
  assert.equal(checkTyping(water, "je voudrais de l'eau s'il vous plait").verdict, "accents");
  assert.equal(checkTyping(water, "je voudrai de l'eau sil vous plait").verdict, "close");
  assert.equal(checkTyping(water, "je veux du pain").verdict, "wrong");
  assert.equal(checkTyping({ ...water, auch: ["Je veux du pain"] }, "je veux du pain").solution, "Je veux du pain");
  assert.equal(checkTyping({ sprache: "id", satz: "Ya." }, "no").verdict, "wrong");
});
test("missing characters are marked without changing the solution", () => {
  const parts = markMissing(water.satz, "je voudrai de l'eau sil vous plait");
  assert.equal(parts.map(part => part.text).join(""), water.satz);
  assert.deepEqual(parts.filter(part => part.missing).map(part => part.text), ["s", "’", "î"]);
});
test("a long answer opens with its statement and first table", () => {
  const table = "| Fall | Grund |\n| --- | --- |\n| A | B |";
  const long = "Erklärung. ".repeat(40).trim();
  assert.deepEqual(answerParts(`**Kern.**\n\n${long}\n\n**Übersicht**\n\n${table}\n\nQuelle.`), { core: "**Kern.**", visual: table, rest: `${long}\n\nQuelle.` });
  const diagram = "```mermaid\nflowchart TD\n\n  A --> B\n```";
  assert.equal(answerParts(`**Kern.**\n\n${diagram}\n\n${long}`).visual, diagram);
});
test("short answers and answers without a statement stay complete", () => {
  for (const answer of ["**Kern.**", "**Kern.**\n\nKurz erklärt.", "**Kern** und mehr.\n\n" + "x ".repeat(400), "Nur Text."]) assert.deepEqual(answerParts(answer), { core: "", visual: "", rest: answer });
});
