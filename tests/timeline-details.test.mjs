import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { timelineLibrary } from "../lib/brain/timeline-library.ts";
import { figureSchema } from "../lib/brain/figure-schema.ts";
import { drawFigure } from "../lib/brain/figure-drawing.ts";
import { timelineDetails } from "../lib/brain/timeline-details.ts";

const points = [{ zeit: "334 v. Chr.", name: "Granikos | erster Sieg" }, { zeit: "333", name: "* Issos | Dareios flieht" }];
const timeline = punkte => figureSchema.parse({ form: "zeitachse", punkte });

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
