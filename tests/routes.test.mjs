import assert from "node:assert/strict";
import test from "node:test";
import { noteHash, parseNoteHash, parseRoute, routeHash } from "../lib/brain/routes.ts";

test("every view is reached again through its own address", () => {
  const views = ["today", "round", "library", "flashcards", "quizzes", "thinking", "electronics", "tutor", "scripts", "collections", "paths", "topics", "connections"];
  const hashes = views.map(view => routeHash({ view }));
  assert.equal(new Set(hashes).size, views.length);
  for (const [index, view] of views.entries()) assert.equal(parseRoute(hashes[index]).view, view);
  assert.equal(routeHash({ view: "home" }), "");
  assert.deepEqual(parseRoute(""), { view: "home" });
});

test("a Gebiet keeps its folder and its tab, without a tab it opens on the first", () => {
  for (const tab of ["entries", "list", "practice", "script"]) {
    const route = { view: "area", topicId: "ordner & mehr/ä", tab };
    assert.deepEqual(parseRoute(routeHash(route)), route);
  }
  assert.deepEqual(parseRoute("#gebiet=swe-topic"), { view: "area", topicId: "swe-topic" });
  assert.equal(routeHash({ view: "area", topicId: "swe-topic" }), "#gebiet=swe-topic");
  assert.deepEqual(parseRoute("#gebiet=swe-topic&anderes"), { view: "area", topicId: "swe-topic" });
  assert.deepEqual(parseRoute("#script=script-a"), { view: "scripts", scriptId: "script-a" });
});

test("the round of a language has its own address beside the round of the day", () => {
  assert.deepEqual(parseRoute(routeHash({ view: "round", topicId: "ordner & mehr/ä" })), { view: "round", topicId: "ordner & mehr/ä" });
  assert.deepEqual([routeHash({ view: "round" }), parseRoute("#runde"), parseRoute("#runde=")], ["#runde", { view: "round" }, { view: "round" }]);
});

test("a lesson of a course has its own address", () => {
  assert.deepEqual(parseRoute(routeHash({ view: "lesson", lessonId: "abschluss-swe & 1" })), { view: "lesson", lessonId: "abschluss-swe & 1" });
});

test("an open script, collection or path has its own address below its view", () => {
  for (const route of [{ view: "scripts", scriptId: "skript 1" }, { view: "collections", collectionId: "sammlung/ä" }, { view: "paths", pathId: "pfad&2" }, { view: "electronics", itemId: "teil-led" }]) {
    assert.deepEqual(parseRoute(routeHash(route)), route);
    assert.notEqual(routeHash(route), routeHash({ view: route.view }));
  }
  // The chapter to start with is no part of the address: a reload continues at the saved position.
  assert.equal(routeHash({ view: "scripts", scriptId: "a", chapterId: "b" }), "#script=a");
});

test("a broken or unknown address leads to the start page", () => {
  assert.deepEqual(parseRoute("#gebiet=%E0%A4%A"), { view: "home" });
  assert.deepEqual(parseRoute("#gebiet="), { view: "home" });
  assert.deepEqual(parseRoute("#unbekannt"), { view: "home" });
  assert.equal(parseNoteHash("#note=%E0%A4%A"), null);
  assert.equal(parseNoteHash("#heute"), null);
  assert.equal(parseNoteHash(noteHash("notiz ä&1")), "notiz ä&1");
});
