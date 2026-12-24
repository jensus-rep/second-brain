import test from "node:test";
import assert from "node:assert/strict";
import { cardText, excerpt, markHits, plainText, searchAll, searchTerms } from "../lib/brain/search-all.ts";
import { emptyWorkspace } from "../lib/brain/model.ts";

const at = "2026-12-01T08:00:00.000Z";
const topic = (id, title, parentId = null) => ({ id, title, description: "", color: "blue", parentId });
const note = (id, title, extra = {}) => ({ id, title, summary: "", content: "", topicId: "pm", tags: [], relatedIds: [], favorite: false, archived: false, createdAt: at, updatedAt: at, ...extra });
const card = (id, question, answer, noteId = "a") => ({ id, question, answer, noteId, dueAt: at, intervalDays: 0, reviews: 0 });
const workspace = {
  ...emptyWorkspace, topics: [topic("pm", "Projekte"), topic("scrum", "Scrum", "pm")],
  notes: [
    note("a", "Velocity: Tempo eines Teams", { tags: ["planung", "scrum"] }),
    note("b", "Scrum", { summary: "Rahmenwerk", content: "Ein Sprint endet mit dem Review." }),
    note("c", "Rollen in Scrum", { content: "![Bild](/api/media/00000000-0000-0000-0000-000000000000 \"Sprintverlauf\")" }),
    note("d", "Überraschungen", { content: "Die Schätzung nutzt Velocity." }),
    note("e", "Altes Scrum", { archived: true }),
  ],
  cards: [card("k1", "Was ist Velocity?", "**Erledigte Punkte je Sprint**"), card("k2", "Wie oft?", "Jeder Sprint zählt."), card("k3", "Alter Sprint?", "Ja", "e"),
    card("k4", "Guten Tag", "```vokabel\n{ \"sprache\": \"fr\", \"satz\": \"Bonjour à tous.\" }\n```", null)],
  scripts: [{ id: "s", title: "Skript", summary: "", introduction: "", topicId: "pm", tags: [], status: "ready", readingPosition: null, createdAt: at, updatedAt: at,
    chapters: [{ id: "c1", title: "Anfang", content: "Der Sprint beginnt.", sources: [] }, { id: "c2", title: "Sprint planen", content: "", sources: [] }] }],
};
const ids = list => list.map(item => item.id);

test("the best match comes first: exact title, word in the title, tag, text", () => {
  assert.deepEqual(ids(searchAll(workspace, "scrum").notes), ["b", "c", "a"]);
  assert.deepEqual(ids(searchAll(workspace, "velocity").notes), ["a", "d"]);
  assert.deepEqual(ids(searchAll(workspace, "scrum").topics), ["scrum"]);
  assert.deepEqual(searchAll(workspace, "scrum").tags, [{ tag: "scrum", notes: 1 }]);
});

test("cards and chapters are found, their heading before their text", () => {
  assert.deepEqual(ids(searchAll(workspace, "velocity").cards), ["k1"]);
  assert.deepEqual(ids(searchAll(workspace, "sprint").cards).sort(), ["k1", "k2"], "cards of archived entries stay out");
  assert.deepEqual(searchAll(workspace, "sprint").chapters.map(hit => [hit.chapter.id, hit.index]), [["c2", 1], ["c1", 0]]);
});

test("accents, case and several words do not matter, every word must occur", () => {
  assert.deepEqual(ids(searchAll(workspace, "UBERRASCHUNG").notes), ["d"]);
  assert.deepEqual(ids(searchAll(workspace, "bonjour a").cards), ["k4"]);
  assert.deepEqual(ids(searchAll(workspace, "review sprint").notes), ["b"]);
  assert.deepEqual(ids(searchAll(workspace, "review kanban").notes), []);
  assert.deepEqual(searchAll(workspace, "   "), { topics: [], notes: [], cards: [], chapters: [], tags: [] });
});

test("addresses of pictures are no text, their captions are", () => {
  assert.deepEqual(ids(searchAll(workspace, "media").notes), []);
  assert.deepEqual(ids(searchAll(workspace, "sprintverlauf").notes), ["c"]);
});

test("a card shows its prompt and the core of its answer", () => {
  assert.deepEqual(cardText(workspace.cards[0]), { question: "Was ist Velocity?", answer: "Erledigte Punkte je Sprint" });
  assert.equal(cardText(workspace.cards[3]).answer, "Bonjour à tous.");
  assert.equal(plainText("## Titel\n\n- **Fett** und `code`\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n```js\nweg()\n```"), "Titel Fett und code a b 1 2");
  assert.equal(plainText("snake_case_name und _betont_"), "snake_case_name und betont");
});

test("excerpts start near the hit and hits are marked in the original spelling", () => {
  const long = "Wort ".repeat(30) + "Prüfung am Ende";
  assert.match(excerpt(long, searchTerms("prufung")), /^… (Wort )+Prüfung am Ende$/);
  assert.equal(excerpt("Kurzer Text", ["fehlt"], "Ersatz"), "Ersatz");
  assert.deepEqual(markHits("Prüfung prüfen", searchTerms("pruf")), [{ text: "Prüf", hit: true }, { text: "ung ", hit: false }, { text: "prüf", hit: true }, { text: "en", hit: false }]);
  assert.deepEqual(markHits("Abc", ["a"]), [{ text: "Abc", hit: false }], "single letters are not marked");
});
