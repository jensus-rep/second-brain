import test from "node:test";
import assert from "node:assert/strict";
import { emptyWorkspace } from "../lib/brain/model.ts";
import { compareSpeech, dialogsOf, isPractice, lessonSteps, numbered, wordsInOrder } from "../lib/brain/lesson.ts";
import { annotateSpoken, isSpoken, lexiconFor, phrasesOf, speakable, SPOKEN_TAG, spokenPart, translate } from "../lib/brain/spoken.ts";
import { spokenLabels } from "../lib/brain/drawing-labels.ts";
import { textMarks } from "../lib/brain/diagram-marks.ts";
import { formatVocabulary } from "../lib/brain/vocabulary.ts";

const stamp = "2026-12-24T08:00:00.000Z";
const note = (id, topicId, content) => ({ id, title: id, summary: "", content, topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: stamp, updatedAt: stamp });
const topic = (id, title) => ({ id, title, description: "", color: "green", parentId: null });
const card = (id, noteId, vocabulary) => ({ id, noteId, question: "Ich lerne.", answer: formatVocabulary(vocabulary), reviews: 0, intervalDays: 0, dueAt: stamp });
const lesson = `## Bausteine

- **Apa arti kata ini?** – Was bedeutet dieses Wort? *arti* = Bedeutung, *kata* = Wort, *ini* = dies.
- **Bisa diulangi?** – Können Sie das wiederholen?
- **Saya tidak tahu.** – Ich weiß es nicht.
- *rumah* – Haus; ein Gebäude.

Das Wort klingt wie in **singen**.

## Gespräch

Du: *Apa arti kata „lelah“?* – Was bedeutet „lelah“?

Tutor: *Saya lelah.* – Ich bin müde.

Du: *Oh, saya juga lelah.* – Oh, ich bin auch müde. (*juga* = auch.)

## Aktiv üben

Ergänze laut:

1. „Ich weiß es nicht.“ → *Saya ___ tahu.*
2. Bitte um Wiederholung.
3. Nenne deinen Ort.

**Musterlösungen:** 1. *tidak* 2. *Bisa diulangi?* oder *Tolong diulangi.* 3. *Saya tinggal di [Ort].*

**Sprechauftrag mit Tutor:** Begrüße den Tutor. Erfrage am 17. Oktober ein Wort.`;
const workspace = { ...structuredClone(emptyWorkspace), topics: [topic("id-topic", "Indonesisch"), topic("fach", "Fach")], notes: [note("eins", "id-topic", lesson), note("fach-1", "fach", "**wichtig** – sehr")], cards: [card("k1", "eins", { sprache: "id", satz: "Saya belajar di Berlin.", woerter: [["Saya", "ich"], ["belajar", "lernen"]] })] };
const lexicon = lexiconFor(workspace, "id");
const section = (content, key = "a") => [{ key, content }];

test("phrases keep the meaning that stands beside them and nothing after it", () => {
  const meanings = Object.fromEntries(phrasesOf(lesson).map(phrase => [phrase.text, phrase.meaning]));
  assert.equal(meanings["Apa arti kata ini?"], "Was bedeutet dieses Wort?");
  assert.deepEqual([meanings.arti, meanings.kata, meanings.ini, meanings.rumah], ["Bedeutung", "Wort", "dies", "Haus"]);
  assert.deepEqual(phrasesOf("*5 cinq* · **Nous sommes le dix-sept.** = Heute ist der 17. Oktober."), [{ text: "cinq", meaning: "5" }, { text: "Nous sommes le dix-sept.", meaning: "Heute ist der 17. Oktober." }]);
  assert.deepEqual(phrasesOf("Wenn **Bisa jelaskan?** – nicht hilft, frage anders."), [], "text that goes on is no meaning");
  assert.deepEqual(phrasesOf("| *Dia lelah.* | Er ist müde. |"), [{ text: "Dia lelah.", meaning: "Er ist müde." }]);
});

test("only the language has a voice", () => {
  for (const text of ["rumah", "Saya tidak tahu.", "Saya … di Berlin", "A: Saya lelah."]) assert.ok(isSpoken(lexicon, text), text);
  for (const text of ["singen", "Musterlösungen:", "Haus", "s", "", "…", "Du"]) assert.ok(!isSpoken(lexicon, text), text);
  assert.equal(translate(lexicon, "saya"), "ich");
  assert.equal(speakable("A: Saya tinggal di [Ort]."), "Saya tinggal di .");
  assert.equal(spokenPart(lexicon, "wie singen: rumah"), "rumah");
  assert.equal(spokenPart(lexicon, "Was folgt auf n?"), null);
  assert.equal(lexiconFor(workspace, "fr"), null, "a language without cards has no words");
});

test("emphasised words become voices, links and German words stay as they are", () => {
  const word = (tagName, value) => ({ type: "element", tagName, children: [{ type: "text", value }] });
  const tree = { type: "root", children: [word("em", "rumah"), word("strong", "singen"), { type: "element", tagName: "a", children: [word("em", "rumah")] }] };
  annotateSpoken(tree, lexicon);
  assert.equal(tree.children[0].children[0].tagName, SPOKEN_TAG);
  assert.equal(tree.children[0].children[0].properties.dataText, "rumah");
  assert.equal(tree.children[1].children[0].type, "text");
  assert.equal(tree.children[2].children[0].children[0].type, "text");
});

test("labels of a drawing are found with all their lines", () => {
  const measure = (text, size) => text.length * size * .5, block = (lines, size = 20) => ({ lines, size, weight: 400, width: 0, height: 0, split: 0 });
  const marks = [...textMarks(block(["Apa arti", "kata ini?"]), 100, 10, "middle"), ...textMarks(block(["Was heißt das?"]), 100, 80), ...textMarks(block(["dies: ini"], 16), 10, 120)];
  const labels = spokenLabels({ width: 200, height: 200, marks }, lexicon, measure);
  assert.deepEqual(labels.map(label => label.text), ["Apa arti kata ini?", "ini"]);
  assert.deepEqual([labels[0].x, labels[0].width], [55, 90]);
  assert.ok(labels[0].height > 45, "both lines are covered");
});

test("a lesson reads, repeats, listens, builds, talks and solves", () => {
  const steps = lessonSteps(section(lesson), lexicon), kinds = steps.map(step => step.kind);
  assert.deepEqual(kinds, ["text", "repeat", "repeat", "listen", "repeat", "listen", "build", "text", "dialog", "answer", "answer", "answer", "free"]);
  for (const step of steps.filter(step => step.kind === "listen")) { assert.equal(new Set(step.choices).size, 3); assert.ok(step.choices.includes(step.phrase.meaning)); }
  const build = steps.find(step => step.kind === "build");
  assert.deepEqual([...build.words].sort(), [...wordsInOrder(build.phrase.text)].sort());
  assert.notDeepEqual(build.words, wordsInOrder(build.phrase.text), "the order is not given away");
  const answers = steps.filter(step => step.kind === "answer");
  assert.deepEqual(answers.map(step => [step.solutions, step.open]), [[["Saya tidak tahu."], false], [["Bisa diulangi?", "Tolong diulangi."], false], [["Saya tinggal di [Ort]."], true]]);
  assert.equal(answers[0].instruction, "Ergänze laut:");
  assert.deepEqual(steps.at(-1).tasks, ["Begrüße den Tutor.", "Erfrage am 17. Oktober ein Wort."]);
  assert.deepEqual(lessonSteps(section(lesson), lexicon), steps, "the same entry is the same lesson");
  assert.equal(lessonSteps(section("## Weg\n\nNur deutscher Text."), lexicon).filter(isPractice).length, 0);
});

test("exercises stay text if their solutions do not fit them", () => {
  const [step] = lessonSteps(section("## Üben\n\n1. Eins\n2. Zwei\n\n**Lösung:** 1. *rumah*"), lexicon);
  assert.equal(step.kind, "text");
  assert.ok(step.content.includes("2. Zwei"));
});

test("numbers in the text do not split a list, and dialogs need two people", () => {
  assert.deepEqual(numbered("Sprich zuerst: 1. 21. 2. 80. 3. 81.").items, ["21.", "80.", "81."]);
  assert.deepEqual(dialogsOf(lesson)[0].map(line => [line.who, line.meaning]), [["Du", "Was bedeutet „lelah“?"], ["Tutor", "Ich bin müde."], ["Du", "Oh, ich bin auch müde."]]);
  assert.equal(dialogsOf("**A : Saya lelah.** = Ich bin müde.\n\n**B : Mengapa?** = Warum?\n\n**A : Saya bekerja.** = Ich arbeite.")[0].length, 3);
  assert.deepEqual(dialogsOf("A: *x* – a\n\nA: *y* – b\n\nA: *z* – c"), []);
});

test("speech is compared word by word with the best reading", () => {
  const close = compareSpeech(["Je m'appelle Jens."], ["je m'appelle", "je m’appelle hans"]);
  assert.deepEqual(close.words.map(word => word.heard), [true, true, false]);
  assert.equal(close.verdict, "close");
  assert.equal(compareSpeech(["À bientôt !"], ["a bientot"]).verdict, "clear", "the recogniser writes accents its own way");
  assert.equal(compareSpeech(["Saya mau teh.", "Saya ingin teh."], ["saya ingin teh"]).verdict, "clear");
  assert.equal(compareSpeech(["Terima kasih."], ["guten tag"]).verdict, "unclear");
});
