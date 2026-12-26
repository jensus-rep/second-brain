import test from "node:test";
import assert from "node:assert/strict";
import { answerParts } from "../lib/brain/answer-parts.ts";
import { referenceAnswer } from "../lib/brain/answer-comparison.ts";
import { parseBlock } from "../lib/brain/content-blocks.ts";
import { partCount } from "../lib/brain/diagram-marks.ts";
import { buildPlan, pairMarks, tweenDrawing } from "../lib/brain/drawing-motion.ts";
import { drawFigure, drawStates } from "../lib/brain/figure-drawing.ts";
import { figureSchema } from "../lib/brain/figure-schema.ts";
import { noteVisuals } from "../lib/brain/glossary.ts";
import { noteLearningVisuals } from "../lib/brain/quiz-learning.ts";
import { wordCount } from "../lib/brain/reading-time.ts";
import { emptyWorkspace } from "../lib/brain/model.ts";
import { plainText, searchAll } from "../lib/brain/search-all.ts";

const measure = (text, size, weight) => [...text].reduce((sum, letter) => sum + (/[ilj.,:'|]/.test(letter) ? .27 : /[mwMW]/.test(letter) ? .85 : /[A-Z]/.test(letter) ? .68 : .55), 0) * size * (weight > 500 ? 1.04 : 1);
const texts = drawing => drawing.marks.filter(mark => mark.kind === "text");
const paths = drawing => drawing.marks.filter(mark => mark.kind === "path");
const draw = (figure, width = 700) => drawFigure(figureSchema.parse(figure), width, measure);
const fence = figure => "```schaubild\n" + JSON.stringify(figure, null, 1) + "\n```";
const FLOW = 'flowchart TD\n  A["Messen: jeden Tag"] --> B["Auswerten"]\n  B --> C["Anpassen"]\n  C --> A';

const SAMPLES = {
  vergleich: { form: "vergleich", mitte: "oder", seiten: [{ titel: "* Präzise | wenig Streuung", punkte: ["Werte liegen eng", "Mittel kann falsch sein"] }, { titel: "Richtig", punkte: ["Mittel stimmt"] }] },
  stufen: { form: "stufen", stufen: ["Daten | rohe Werte", "Information", "* Wissen | verstanden und genutzt"] },
  schichten: { form: "schichten", schichten: ["Oberfläche | sichtbar", "Logik", "* Datenbank | Fundament"] },
  eisberg: { form: "schichten", wasserlinie: 1, schichten: ["Verhalten", "Werte", "* Annahmen"] },
  pyramide: { form: "schichten", gestalt: "pyramide", schichten: ["* Ziel", "Strategie | der Weg", "Maßnahmen"] },
  trichter: { form: "schichten", gestalt: "trichter", schichten: ["Besuche | 1000", "Anmeldungen | 100", "* Käufe | 10"] },
  sanduhr: { form: "schichten", gestalt: "sanduhr", schichten: ["Einleitung | breit", "* Frage", "Methode", "Ergebnis", "Ausblick | breit"] },
  saeulen: { form: "saeulen", dach: "* Vernunft", saeulen: ["Freiheit", "Pflicht | aus Einsicht", "Würde"], sockel: "Erfahrung" },
  ringe: { form: "ringe", ringe: ["* Kern | das Selbst", "Familie", "Stadt", "Welt | alle Menschen"] },
  zweiKreise: { form: "schnittmenge", kreise: ["Körper", "Geist"], mitte: "* Mensch" },
  dreiKreise: { form: "schnittmenge", kreise: ["Nutzen", "Technik", "Markt"], mitte: "* Produkt", legende: ["Nutzen | gewollt", "Technik | machbar"] },
  waage: { form: "waage", schwerer: "links", paare: [["* Lust | dauerhaft", "Schmerz"], ["Ruhe", "Unruhe"]] },
  spektrum: { form: "spektrum", von: "Feigheit", bis: "Tollkühnheit", punkte: [{ bei: 10, name: "zu wenig" }, { bei: 50, name: "* Mut | die Mitte" }, { bei: 90, name: "zu viel" }] },
  matrix: { form: "matrix", x: "Aufwand", y: "Nutzen", felder: ["* Sofort | leicht und wirksam", "Planen", "Nebenbei", "Lassen"] },
  raster: { form: "raster", spalten: ["Vorhersage ja", "Vorhersage nein"], zeilen: [{ titel: "Wirklich ja", felder: ["* 40", "10"] }, { titel: "Wirklich nein", felder: ["5", "45"] }] },
  reihe: { form: "raster", zeilen: [{ felder: ["a = 1", "b = a", "* a = 2"] }] },
  zeitachse: { form: "zeitachse", punkte: [{ zeit: "1492", name: "* Kolumbus | erreicht die Karibik" }, { zeit: "1494", name: "Tordesillas" }, { zeit: "1521", name: "Tenochtitlan fällt" }] },
  wirkung: { form: "wirkung", ursachen: ["Hunger", "Schulden | nach Kriegen"], kern: "* Revolution", folgen: ["Republik", "Terror", "Napoleon"] },
  kurven: { form: "diagramm", x: "Zeit", y: "Umfang", linien: [{ name: "Plan", punkte: [[0, 100], [100, 0]], gestrichelt: true, namebei: [20, 90] }, { name: "Ist", punkte: [[0, 100], [40, 80], [80, 30]], betont: true, glatt: true, namebei: [52, 60] }], marken: [{ bei: 80, name: "heute" }], legende: ["* Ist | was wirklich offen ist"] },
  punkte: { form: "diagramm", punkte: [{ orte: [[10, 10], [20, 25]] }, { art: "ring", orte: [[80, 80]] }, { art: "kreuz", betont: true, orte: [[50, 50]] }, { art: "quadrat", orte: [[60, 20]] }] },
  balken: { form: "diagramm", balken: [{ name: "Kern", wert: 80, zahl: "80 %" }, { name: "* Rest", wert: 20, zahl: "20 %" }] },
  gleichung: { form: "gleichung", zeilen: [["* 9,5 | Erwartung", "=", "(4 | günstig", "+", "4 · 9 | wahrscheinlich", "+", "17) | ungünstig", ": 6"]] },
  spuren: { form: "spuren", von: 0, bis: 15, werte: [0, 5, 10, 15], spuren: [{ titel: "Auto", balken: [{ von: 0, bis: 5, name: "Laden" }, { von: 5, bis: 15, name: "* Fahrt", offen: true }] }, { titel: "Fahrer", balken: [{ von: 3, bis: 9, name: "Wartet" }] }], marken: [{ bei: 3, name: "Abbruch" }] },
  ablauf: { form: "ablauf", quelle: FLOW },
  bild: { form: "bild", hoehe: 200, teile: ["kreis 180 90 60 akzent", "mensch 60 180 90", "kasten 280 40 60 60 8", "pfeil 120 90 90 120", "bogen 240 90 270 60 280 80 akzent", "pfad M10 190H350 fein", "text 180 95 mitte 16 fett Sonne", "nummer 310 150 1"], legende: ["1 Erde | dreht sich"] },
  wandel: { form: "wandel", regler: "Zeit", zustaende: [{ name: "früh", text: "Wenig ist da.", bild: { form: "stufen", stufen: ["* Daten", "Wissen"] } }, { name: "spät", bild: { form: "stufen", stufen: ["Daten", "* Wissen | verstanden", "Können"] } }] },
};

test("a sample exists for every form", () => {
  const forms = figureSchema.innerType().options.map(option => option.shape.form.value);
  assert.deepEqual([...new Set(Object.values(SAMPLES).map(sample => sample.form))].sort(), [...forms].sort());
});

test("figures stay inside their field, keep every word and never lay text on text", () => {
  for (const [name, sample] of Object.entries(SAMPLES)) for (const width of [280, 340, 520, 700, 1000]) {
    const drawing = draw(sample, width), where = `${name} at ${width}`;
    assert.ok(drawing.width <= width + 1, `${where} is ${drawing.width} wide`);
    assert.doesNotMatch(JSON.stringify(drawing), /NaN|null|Infinity/, where);
    const boxes = texts(drawing).map(mark => {
      const w = measure(mark.text, mark.size, mark.weight), left = mark.anchor === "start" ? mark.x : mark.anchor === "end" ? mark.x - w : mark.x - w / 2;
      return { text: mark.text, left, right: left + w, top: mark.y - mark.size * .75, bottom: mark.y + mark.size * .1 };
    });
    for (const [index, box] of boxes.entries()) {
      assert.ok(box.left > -3 && box.right < drawing.width + 3 && box.top > -3 && box.bottom < drawing.height + 3, `${where}: „${box.text}“ leaves the drawing`);
      for (const other of boxes.slice(index + 1)) assert.ok(box.right <= other.left + 1 || other.right <= box.left + 1 || box.bottom <= other.top + 1 || other.bottom <= box.top + 1, `${where}: „${box.text}“ on „${other.text}“`);
    }
    const shown = texts(drawing).map(mark => mark.text).join("").replace(/[-\s]/g, "");
    if (["ablauf", "bild", "wandel"].includes(sample.form)) continue;
    const { form, gestalt, schwerer, ...content } = sample;
    const strings = value => typeof value === "string" ? [value] : value && typeof value === "object" ? Object.entries(value).flatMap(([key, part]) => key === "art" ? [] : strings(part)) : [];
    for (const text of strings(content)) for (const part of text.replace(/^\* /, "").split(" | ")) assert.ok(shown.includes(part.replace(/[-\s]/g, "")), `${where}: „${part}“ is missing`);
  }
});

test("a leading star is the accent and never shows as text", () => {
  for (const name of ["vergleich", "stufen", "schichten", "pyramide", "saeulen", "ringe", "spektrum", "matrix", "raster", "zeitachse", "balken", "gleichung", "spuren"]) {
    const drawing = draw(SAMPLES[name]);
    assert.ok(paths(drawing).some(mark => mark.fill === "accent" || mark.line === "accent"), name);
    assert.ok(texts(drawing).every(mark => !mark.text.startsWith("*")), name);
    const plain = draw(JSON.parse(JSON.stringify(SAMPLES[name]).replaceAll('"* ', '"')));
    assert.ok(paths(plain).filter(mark => mark.fill === "accent" || mark.line === "accent").length < paths(drawing).filter(mark => mark.fill === "accent" || mark.line === "accent").length, name);
  }
});

test("shapes of the layers differ, a flow may carry a headline", () => {
  const shape = gestalt => JSON.stringify(paths(draw({ form: "schichten", gestalt, schichten: ["Eins", "Zwei", "Drei"] })));
  assert.equal(new Set(["block", "pyramide", "trichter", "sanduhr"].map(shape)).size, 4);
  assert.equal(parseBlock("schaubild", JSON.stringify({ ...SAMPLES.ablauf, titel: "Kreislauf", text: "Er beginnt von vorn." })).data.titel, "Kreislauf");
});

test("broken figures report an error instead of throwing", () => {
  for (const broken of [
    { form: "unbekannt" }, { form: "stufen", stufen: ["nur eine"] },
    { form: "raster", spalten: ["a", "b"], zeilen: [{ titel: "x", felder: ["1"] }] },
    { form: "raster", zeilen: [{ felder: ["1", "2"] }, { felder: ["1"] }] },
    { form: "diagramm" }, { form: "spuren", von: 0, bis: 5, spuren: [{ titel: "a", balken: [{ von: 3, bis: 9, name: "zu lang" }] }] },
    { form: "ablauf", quelle: "gantt\n  title x" }, { form: "ablauf", quelle: "flowchart TD\n  A -->" },
    { form: "bild", hoehe: 100, teile: ["stern 1 2 3"] }, { form: "bild", hoehe: 100, teile: ['pfad M0 0" onload="x'] }, { form: "bild", hoehe: 100, teile: ["kreis 1 zwei 3"] },
  ]) assert.equal(parseBlock("schaubild", JSON.stringify(broken)).ok, false, JSON.stringify(broken));
  assert.equal(parseBlock("schaubild", "{").ok, false);
});

test("a figure counts as a picture wherever entries and answers are read", () => {
  const block = fence(SAMPLES.stufen), long = "Eine lange Erklärung. ".repeat(20).trim();
  assert.equal(wordCount(`Drei kurze Wörter\n\n${block}`), 3);
  assert.deepEqual(noteVisuals(`## Aufbau\n\n${block}`), [{ kind: "block", markdown: block, heading: "Aufbau" }]);
  assert.deepEqual(noteLearningVisuals(`## Aufbau\n\n${block}`).map(visual => visual.kind), ["diagram"]);
  assert.deepEqual(noteLearningVisuals("```schaubild\n{}\n```"), []);
  assert.equal(answerParts(`**Kern.**\n\n${block}\n\n${long}`).visual, block);
  assert.equal(plainText(`Vorher.\n\n${block}`), "Vorher.");
  const at = "2026-12-01T08:00:00.000Z", content = [SAMPLES.stufen, SAMPLES.bild, SAMPLES.ablauf].map(fence).join("\n\n");
  const workspace = { ...emptyWorkspace, notes: [{ id: "a", title: "Notiz", summary: "", content, topicId: null, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: at, updatedAt: at }] };
  for (const query of ["rohe werte", "verstanden", "sonne", "auswerten", "dreht sich"]) assert.equal(searchAll(workspace, query).notes.length, 1, query);
  for (const query of ["stufen", "teile", "kreis", "mitte", "quelle", "legende"]) assert.equal(searchAll(workspace, query).notes.length, 0, query);
  assert.equal(referenceAnswer(`**Kern.**\n\n${block}\n\nDanach.`), "Kern. Danach.");
});

test("every form is told in parts without a gap, at every width with the same number", () => {
  const parts = { vergleich: 2, stufen: 3, schichten: 3, eisberg: 3, pyramide: 3, trichter: 3, sanduhr: 5, saeulen: 5, ringe: 4, zweiKreise: 3, dreiKreise: 6, waage: 2, spektrum: 3, matrix: 4, raster: 2, reihe: 3, zeitachse: 3, wirkung: 6, punkte: 4, balken: 2, gleichung: 5, spuren: 3, ablauf: 3, bild: 1, wandel: 2 };
  for (const [name, count] of Object.entries(parts)) for (const width of [280, 520, 1000]) {
    const drawing = draw(SAMPLES[name], width), found = new Set(drawing.marks.flatMap(mark => mark.part ?? []));
    assert.equal(partCount(drawing.marks), count, `${name} at ${width}`);
    for (let part = 0; part < count; part++) assert.ok(found.has(part), `${name} at ${width}: part ${part} is empty`);
    const plan = buildPlan(drawing);
    assert.equal(plan.at.length, drawing.marks.length); assert.ok(plan.at.every(Number.isFinite) && plan.end <= 3000, `${name} stands after ${plan.end} ms`);
  }
});

test("the word schritt divides a free picture into parts", () => {
  const drawing = draw({ form: "bild", hoehe: 100, teile: ["linie 0 50 360 50", "schritt", "kreis 50 50 20", "schritt", "kreis 150 50 20", "text 150 90 mitte 16 zwei"], legende: ["Mehr"] });
  assert.deepEqual([...new Set(drawing.marks.map(mark => mark.part))], [undefined, 0, 1, 2]);
  assert.equal(drawing.marks.filter(mark => mark.kind === "text").length, 2);
});

test("a changing figure moves its marks from one state to the next on a sheet of one size", () => {
  const figure = figureSchema.parse({ form: "wandel", zustaende: [
    { name: "a", bild: { form: "diagramm", balken: [{ name: "x", wert: 20, zahl: "20 %" }, { name: "y", wert: 50 }] } },
    { name: "b", bild: { form: "diagramm", balken: [{ name: "x", wert: 80, zahl: "80 %" }, { name: "y", wert: 50 }, { name: "z", wert: 10 }] } }] });
  const [from, to] = drawStates(figure, 500, measure), half = tweenDrawing(from, to, .5);
  assert.deepEqual([from.width, from.height], [to.width, to.height]);
  assert.ok(half.marks.some(mark => mark.text === "50 %"), "numbers count up on the way");
  assert.ok(half.marks.some(mark => mark.alpha === .5), "new marks fade in");
  assert.doesNotMatch(JSON.stringify(half), /NaN|undefined/);
  assert.equal(tweenDrawing(from, to, 1), to);
  assert.deepEqual(pairMarks(to.marks, to.marks), to.marks.map((_, index) => index));
  for (const broken of [{ form: "wandel", zustaende: [{ name: "a", bild: figure.zustaende[0].bild }] }, { form: "wandel", anfang: 3, zustaende: figure.zustaende }, { form: "wandel", zustaende: [{ name: "a", bild: { form: "wandel", zustaende: [] } }, { name: "b", bild: { form: "ablauf", quelle: "nichts" } }] }])
    assert.equal(figureSchema.safeParse(broken).success, false);
});
