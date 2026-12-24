import test from "node:test";
import assert from "node:assert/strict";
import { diagramForm } from "../lib/brain/diagram-graph.ts";
import { drawDiagram } from "../lib/brain/diagram-drawing.ts";
import { syllables, wrapText } from "../lib/brain/diagram-text.ts";
import { topicSign } from "../lib/brain/diagram-signs.ts";
import { seedWorkspace } from "../lib/brain/seed.ts";

const measure = (text, size, weight) => [...text].reduce((sum, letter) => sum + (/[ilj.,:'|]/.test(letter) ? .27 : /[mwMW]/.test(letter) ? .85 : /[A-Z]/.test(letter) ? .68 : .55), 0) * size * (weight > 500 ? 1.04 : 1);
const chart = (...lines) => ["flowchart TD", ...lines].join("\n");
const texts = drawing => drawing.marks.filter(mark => mark.kind === "text");
const words = drawing => texts(drawing).map(mark => mark.text).join(" ");

const LOOP = chart('A["Story klären"] --> B["Verdeckt schätzen"]', 'B --> C["Unterschiede besprechen"]', 'C --> D{"Weitere Runde?"}', "D -->|Ja| B", 'D -->|Nein| E["Team schätzt gemeinsam"]');
const TREE = chart('K["Künstliche Intelligenz"] --> M["Machine Learning"]', 'K -.-> R["Regelbasierte Systeme, Suche, Logik"]', 'M --> S["Supervised Learning"]', 'M --> U["Unsupervised Learning"]', 'M --> F["Self-Supervised Learning"]', 'M --> V["Reinforcement Learning"]');
const SAMPLES = {
  steps: chart('A["1 Orientierung"] --> B["2 Projektstart"] --> C["3 Durchführung"]'),
  back: chart('A["Aufrufen"] --> B["Ausführen"]', 'B --> C["Pausieren"]', 'C -. "nächster Abruf" .-> B'),
  ring: chart('A["Annahmen formulieren"] --> B["Prototypen"]', 'B --> C["Überprüfen"]', "C --> A"),
  mutual: chart('A["Zeit"] <--> B["Kosten"]', 'B <--> C["Qualität"]', "C <--> A"),
  choice: chart('A{"Was verneinst du?"} -->|"Tun, Eigenschaft"| B["tidak"]', 'A -->|"Nomen"| C["bukan"]', 'A -->|"noch nicht"| D["belum"]'),
  topics: 'mindmap\n  root(("Alltag"))\n    Tätigkeiten\n    Orte\n    Reihenfolge\n    Rückfragen',
  deepMap: "mindmap\n  root((Wissen))\n    Verstehen\n      Lesen\n    Anwenden",
  loop: LOOP, tree: TREE,
  merge: chart('A{"Zu schnell?"} -->|Ja| B["Bisa bicara lebih pelan?"]', 'A -->|Nein| C["Danken"]', "B --> C"),
  apart: chart('A["21 Punkte"] --> B["5 Sprints"]', 'B ~~~ C["18 Punkte"]', 'C --> D["6 Sprints"]'),
  sentence: chart('A["Saya"] --> B["mau"]', 'B --> C["makan"]'),
};

test("each source gets the form that fits it", () => {
  const kind = source => diagramForm(source)?.kind;
  assert.deepEqual(Object.fromEntries(Object.entries(SAMPLES).map(([name, source]) => [name, kind(source)])), { steps: "steps", back: "steps", ring: "ring", mutual: "ring", choice: "choice", topics: "topics", deepMap: "flow", loop: "flow", tree: "flow", merge: "flow", apart: "flow", sentence: "steps" });
  assert.deepEqual(diagramForm(SAMPLES.back).returns, [{ from: 2, to: 1, label: "nächster Abruf", dashed: true }]);
  assert.equal(diagramForm(SAMPLES.apart).parts.length, 2, "parts that only an invisible link joins stand apart");
  assert.equal(diagramForm("flowchart TD\n A[Eins] -- dann --> B(Zwei)").parts[0].edges[0].label, "dann");
});

test("anything outside the grammar stays with Mermaid", () => {
  for (const source of ["sequenceDiagram\n A->>B: Hallo", chart("subgraph X", "A --> B", "end"), chart("A --> B", "classDef x fill:#f00"), chart("A & B --> C"), chart("A[eins --> B"), chart("A --> A"), chart("A -->"), "mindmap\n  root((Allein))"]) assert.equal(diagramForm(source), null, source);
});

test("drawings stay inside their field, keep every word and never lay text on text", () => {
  const sources = [...Object.values(SAMPLES), ...seedWorkspace.notes.flatMap(note => [...note.content.matchAll(/```mermaid\n([\s\S]*?)```/g)].map(match => match[1]))];
  assert.ok(sources.length > Object.keys(SAMPLES).length);
  for (const source of sources) for (const width of [280, 340, 520, 700, 1000]) {
    const drawing = drawDiagram(diagramForm(source), width, measure), where = `${width}: ${source.slice(0, 60)}`;
    assert.ok(drawing.width <= width + 1, `${where} is ${drawing.width} wide`);
    assert.doesNotMatch(JSON.stringify(drawing), /NaN|null|Infinity/, where);
    const boxes = texts(drawing).map(mark => {
      const w = measure(mark.text, mark.size, mark.weight), left = mark.anchor === "start" ? mark.x : mark.anchor === "end" ? mark.x - w : mark.x - w / 2;
      return { text: mark.text, left, right: left + w, top: mark.y - mark.size * .75, bottom: mark.y + mark.size * .1 };
    });
    for (const [index, box] of boxes.entries()) {
      assert.ok(box.left > -2 && box.right < drawing.width + 2 && box.top > -2 && box.bottom < drawing.height + 2, `${where}: „${box.text}“ leaves the drawing`);
      for (const other of boxes.slice(index + 1)) assert.ok(box.right <= other.left + 1 || other.right <= box.left + 1 || box.bottom <= other.top || other.bottom <= box.top, `${where}: „${box.text}“ on „${other.text}“`);
    }
    const shown = words(drawing).replace(/[-\s]/g, "");
    for (const word of source.match(/"[^"]+"/g) ?? []) for (const part of word.slice(1, -1).replace(/^\d+ /, "").split(/ · |: | /)) assert.ok(shown.includes(part.replace(/[-\s]/g, "")), `${where}: „${part}“ is missing`);
  }
});

test("the accent marks exactly one beginning, also when a step leads back to it", () => {
  const starts = source => drawDiagram(diagramForm(source), 700, measure).marks.filter(mark => mark.kind === "path" && mark.fill === "accent").length;
  for (const name of ["steps", "back", "ring", "choice", "loop", "tree", "merge"]) assert.equal(starts(SAMPLES[name]), 1, name);
  assert.equal(starts(SAMPLES.mutual), 0);
  const feedback = drawDiagram(diagramForm(chart('G["Gliederung"] --> F["Fassung"]', 'F --> A["Abgabe"]', 'A -.->|"Feedback"| G', 'R["Roter Faden"] -.-> F')), 700, measure);
  const accent = feedback.marks.findIndex(mark => mark.fill === "accent");
  assert.equal(feedback.marks[accent + 1].text, "Gliederung");
});

test("a line that leads back is drawn in the accent colour", () => {
  for (const name of ["back", "loop"]) assert.ok(drawDiagram(diagramForm(SAMPLES[name]), 340, measure).marks.some(mark => mark.line === "accent"), name);
});

test("times in front of steps replace the count", () => {
  const drawing = drawDiagram(diagramForm(chart('A["0: Parken"] --> B["5: Fahren"] --> C["7: Parken"]')), 340, measure);
  assert.deepEqual(texts(drawing).map(mark => mark.text), ["0", "Parken", "5", "Fahren", "7", "Parken"]);
});

test("long words break at syllables and joints", () => {
  assert.deepEqual(syllables("Unterstützungsbedarf"), ["Unter", "stüt", "zungs", "be", "darf"]);
  const lines = (word, width) => wrapText(word, width, 16, 400, measure).lines;
  assert.deepEqual(lines("Umgangssprache", 80), ["Umgangs-", "sprache"]);
  assert.deepEqual(lines("Forschungsinstituts", 100), ["Forschungs-", "instituts"]);
  assert.deepEqual(lines("kurz und gut", 76), ["kurz und", "gut"]);
  assert.equal(lines("Rücksprünge", 70).join(""), "Rück-sprünge");
});

test("topic signs carry one accent and fit the known topics", () => {
  for (const topic of ["Begrüßen", "Orte", "Zahlen bauen", "Verneinen", "Wörter sichern"]) {
    const accents = topicSign(topic).filter(mark => mark.fill === "accent" || mark.line === "accent");
    assert.ok(accents.length >= 1 && accents.length <= 2, topic);
  }
  assert.equal(topicSign("Etwas ganz Anderes"), null);
  assert.equal(topicSign("Antworten"), null);
});
