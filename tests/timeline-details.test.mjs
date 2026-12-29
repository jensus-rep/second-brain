import test from "node:test";
import assert from "node:assert/strict";
import { figureSchema } from "../lib/brain/figure-schema.ts";
import { drawFigure } from "../lib/brain/figure-drawing.ts";
import { timelineDetails } from "../lib/brain/timeline-details.ts";

const points = [{ zeit: "334 v. Chr.", name: "Granikos | erster Sieg" }, { zeit: "333", name: "* Issos | Dareios flieht" }];
const timeline = punkte => figureSchema.parse({ form: "zeitachse", punkte });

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
