import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { timelineLibrary } from "../lib/brain/timeline-library.ts";
import { figureSchema } from "../lib/brain/figure-schema.ts";
import { drawFigure } from "../lib/brain/figure-drawing.ts";
import { timelineDetails } from "../lib/brain/timeline-details.ts";
import { pictureRound, pictureSeries } from "../lib/brain/picture-round.ts";
import { knowledgePause } from "../lib/brain/knowledge-pause.ts";

const points = [{ zeit: "334 v. Chr.", name: "Granikos | erster Sieg" }, { zeit: "333", name: "* Issos | Dareios flieht" }];
const timeline = punkte => figureSchema.parse({ form: "zeitachse", punkte });

test("picture practice covers every illustrated series and never grades an unchanged order", () => {
  for (const { heading, events } of timelineLibrary) {
    const punkte = events.map(([zeit, name]) => ({ zeit, name }));
    const content = "```schaubild\n" + JSON.stringify({ form: "zeitachse", titel: heading, punkte }) + "\n```";
    const groups = pictureSeries(content);
    assert.equal(groups.length, 1, heading);
    for (let turn = 0; turn < events.length; turn++) {
      const round = pictureRound(groups, turn);
      assert.equal(round.target.title, events[turn][1]);
      assert.equal(new Set(round.choices.map(card => card.label)).size, 3);
      assert.ok(round.choices.includes(round.target));
      assert.notDeepEqual(round.options, round.order);
      assert.deepEqual(groups[0].scenes.filter(scene => round.options.includes(scene)), round.order);
    }
  }
  assert.equal(pictureRound(pictureSeries("```schaubild\n{zeitachse}\n```"), 0), null);
});

test("a daily pause is stable, skips the archive and respects later corrections and active tests", () => {
  const note = id => ({ id, title: id, summary: "Ein kurzer Gedanke.", content: "", relatedIds: [] });
  const question = { id: "q", noteIds: ["b"], prompt: "Warum?", correctOptionIds: ["a"] };
  const run = (day, choice) => ({ finishedAt: day, questions: [question], answers: [{questionId: "q", selectedOptionIds: [choice]}] });
  const wrong = run("2026-03-01", "b");
  const workspace = { notes: [{...note("a"), content:"![Bild](/api/media/00000000-0000-4000-8000-000000000001)", relatedIds:["c"]},
    note("b"), note("c"), {...note("d"), archived:true}, note("e"), note("f"), note("g")],
    quizRuns:[wrong], quizQuestions:[question], cards:[{noteId:"e",reviews:2,dueAt:"2026-03-02"}], topics:[] };
  const pick = (quizRuns = workspace.quizRuns) => knowledgePause({ ...workspace, quizRuns }, Date.parse("2026-03-12"), null);
  const items = pick();
  assert.deepEqual(items, pick());
  assert.equal(items.length, 5);
  assert.equal(new Set(items.map(item => item.note.id)).size, 5);
  assert.equal(items.some(item => item.note.id === "d"), false);
  assert.equal(items.find(item => item.question)?.note.id, "b");
  assert.ok(items.some(item => item.note.id === "e" && item.reason === "Zum Wiederholen"));
  assert.ok(items.some(item => item.note.id === "c" && item.reason.includes("Verknüpft")));
  assert.ok(!pick([wrong, run("2026-03-03", "a")]).some(item => item.question));
  assert.ok(!pick([wrong, run(null, "a")]).some(item => item.question));
});

test("the library matches by timeline, title and date, including recurring titles", () => {
  const images = new Set();
  for (const { heading, events, language } of timelineLibrary) {
    const punkte = events.map(([zeit, name]) => ({ zeit, name })).reverse();
    const figure = figureSchema.parse({ form: "zeitachse", titel: heading, punkte });
    const cards = timelineDetails(figure);
    for (const [i, card] of cards.entries()) {
      assert.equal(card.title, punkte[i].name);
      assert.equal(card.language, language);
      assert.ok(card.image.alt && card.text.length > 50);
      assert.match(card.image.src, /^\/timelines\/[a-z\d-]+\.webp$/);
      assert.equal(readFileSync(new URL("../public" + card.image.src, import.meta.url)).toString("ascii", 8, 12), "WEBP");
      images.add(card.image.src);
    }
    assert.ok(timelineDetails({ ...figure, titel: "Andere Zeitachse" }).every(card => !card));
  }
  assert.equal(images.size, timelineLibrary.flatMap(item => item.events).length);
});

test("abbreviated dates in Caesar's campaign use the same era and only exact dates match", () => {
  const figure = timeline([{ zeit: "49", name: "Rubikon" }, { zeit: "50", name: "Rubikon" }]);
  const cards = timelineDetails({ ...figure, titel: "Vom Konsul zum Diktator" });
  assert.equal(cards[0].when, "49 v. Chr.");
  assert.equal(cards[1], undefined);
});

test("illustrations follow the dated event when points are reordered, with no match on a place alone", () => {
  const events = timelineDetails(timeline([...points].reverse()));
  assert.deepEqual(events.map(card => card.title), ["Issos", "Granikos"]);
  assert.ok(events.every(card => card.image.alt && card.source.startsWith("https://www.livius.org/")));
  const other = timeline([{ zeit: "323", name: "Babylon" }, { zeit: "1950", name: "Granikos" }]);
  assert.deepEqual(timelineDetails(other), [undefined, undefined]);
});

test("an authored detail overrides a default and can use only a private illustration", () => {
  const detail = { text: "Meine Erklärung", bild: { src: "/api/media/37b2c090-4550-4b4b-a547-fbe27cbe81ff", alt: "Fluss" } };
  const make = () => timeline([{ ...points[0], detail }, points[1]]);
  assert.equal(timelineDetails(make())[0].text, detail.text);
  assert.equal(timelineDetails(make())[0].image.src, detail.bild.src);
  detail.bild.src = "https://example.com/image.jpg";
  assert.throws(make);
});

test("the hit regions fit the full timeline in either orientation and cover dates and labels", () => {
  for (const width of [270, 780]) {
    const dated = [...points, { zeit: "331", name: "* Gaugamela | Der entscheidende Sieg" }];
    const { timeline: boxes, width: w, height, marks } = drawFigure(timeline(dated), width, (s, n) => s.length * n / 2);
    assert.equal(boxes.length, dated.length);
    assert.equal(boxes[1].x > 0, width === 780);
    for (const box of boxes) {
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= w && box.y + box.height <= height);
    }
    for (const m of marks.filter(m => m.kind === "text")) {
      const box = boxes[m.part];
      assert.ok(m.x >= box.x && m.x < box.x + box.width && m.y >= box.y && m.y < box.y + box.height);
    }
  }
});
