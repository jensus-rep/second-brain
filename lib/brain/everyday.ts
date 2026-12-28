import { ANCHORS, letterAt, letterStrength } from "./alphabet.ts";
import { tutorDate } from "./learning-tutor.ts";
import { EVERYDAY_SKILLS, type EverydaySkill, type Workspace } from "./model.ts";
import { learningDay, withLearningDay } from "./rounds.ts";
import { createRng } from "./thinking-core.ts";

export const titles: Record<EverydaySkill, string> = {
  alphabet: "Alphabet mit Stellen", zeit: "Zeit bis zur Abfahrt", richtung: "Himmelsrichtungen",
  preis: "Preise vergleichen", kalender: "Wochentage im Kopf", menge: "Liter und Milliliter",
};

type Question = { prompt: string; answer: string; options: string[]; why: string };
export type EverydayRound = {
  id: EverydaySkill; count: number; tip: string; example: string; takeaway: string;
  questions: [Question, Question, Question];
};
const result = (workspace: Workspace, id: EverydaySkill) => workspace.everyday?.find(row => row.id === id);
const days = [1, 3, 7, 14];

/** Bring back a shaky skill tomorrow. A successful one leaves room for something new. */
export function everydaySuggestion(workspace: Workspace, now: number) {
  const today = tutorDate(now);
  const due = (workspace.everyday ?? []).map(row => ({ id: row.id, date: Date.parse(row.date) + days[row.level] * 86400000 }))
    .sort((a, b) => a.date - b.date);
  return due.find(item => item.date <= Date.parse(today))?.id ?? EVERYDAY_SKILLS.find(id => !result(workspace, id)) ?? due[0].id;
}

export function finishEveryday(workspace: Workspace, round: Pick<EverydayRound, "id" | "count">, correct: number, now: Date): Workspace {
  const { id, count } = round, before = result(workspace, id), date = tutorDate(now);
  if ((before?.rounds ?? 0) !== count) return workspace;
  const old = before?.level ?? 0;
  // A second play on the same day is for practice. It cannot grant another level.
  const level = before?.date === date ? old : correct === 3 ? Math.min(3, old + 1) : 0;
  const entry = { id, rounds: count + 1, date, level, correct };
  const day = learningDay(workspace, date);
  return { ...workspace, everyday: [...(workspace.everyday ?? []).filter(row => row.id !== id), entry],
    dailyPackageDays: withLearningDay(workspace, { ...day, everyday: (day.everyday ?? 0) + 1 }) };
}

const clock = (minutes: number) => [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, "0")).join(":");
const euro = (cents: number) => (cents / 100).toFixed(2).replace(".", ",") + " €";
const weekdays = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const compass = ["Norden", "Osten", "Süden", "Westen"];

/** One memory aid, one direct retrieval, one change of perspective and one practical application. */
export function everydayRound(workspace: Workspace, id: EverydaySkill): EverydayRound {
  const count = result(workspace, id)?.rounds ?? 0, rng = createRng(id + "-" + count);
  const question = (prompt: string, answer: string, wrong: string[], why: string): Question =>
    ({ prompt, answer, options: rng.shuffle([answer, ...wrong]), why });
  const pack = (tip: string, example: string, takeaway: string, ...questions: EverydayRound["questions"]) =>
    ({ id, count, tip, example, takeaway, questions });
  if (id === "alphabet") {
    // Close neighbours first, then the gaps between anchors. Include A and B as well.
    const strength = (n: number) => letterStrength(workspace.alphabet, n) ?? 0;
    const anchors = [...ANCHORS].sort((a, b) => strength(a) - strength(b));
    const sequence = [...anchors, 2, ...anchors], index = count % sequence.length;
    const n = sequence[index], anchor = letterAt(n), distance = index <= anchors.length ? 1 : 2;
    const neighbour = n + distance > 26 ? n - distance : n + distance;
    const other = neighbour > n ? n - distance : n + 1;
    return pack(n === 2 ? "Das Alphabet beginnt bei 1. Mit A, B und C hast du die ersten drei Plätze." : "Merke dir jeden fünften Buchstaben. Von dort gehst du nur ein oder zwei Schritte vor oder zurück.",
      [other, n, neighbour].sort((a, b) => a - b).map(i => letterAt(i) + " = " + i).join("   ·   "),
      "Nimm den Anfangsbuchstaben eines Straßennamens und suche den nächsten Fünferschritt.",
      question("An welcher Stelle steht " + anchor + "?", String(n), [String(n - 1), String(n + 1)], anchor + " ist dein Anker für die " + n + "."),
      question("Welcher Buchstabe steht an Stelle " + neighbour + "?", letterAt(neighbour), [anchor, letterAt(other)],
        "Von " + anchor + " aus " + (neighbour > n ? "vorwärts" : "zurück") + " zählen. So kommst du zu " + letterAt(neighbour) + "."),
      question("Die Ordner sind von A bis Z nummeriert. Welche Nummer trägt der Ordner " + letterAt(other) + "?", String(other), [String(n), String(neighbour)],
        anchor + " = " + n + ". " + letterAt(other) + " steht " + (other > n ? "direkt danach" : distance === 1 ? "direkt davor" : "zwei Stellen davor") + "."));
  }
  if (id === "zeit") {
    const hour = rng.int(7, 19) * 60, left = rng.pick([8, 12, 17, 24]), after = rng.pick([5, 10, 15]), walk = rng.pick([6, 9, 11]);
    const start = clock(hour - left), end = clock(hour + after), total = left + after;
    return pack("Rechne erst bis zur vollen Stunde. Addiere dann die Minuten danach.", "08:48 → 09:00 → 09:05   ·   12 + 5 = 17 Min.",
      "Schätze vor deiner nächsten Abfahrt, wie viel Zeit nach dem Fußweg noch bleibt.",
      question("Es ist " + start + " Uhr. Wie viele Minuten fehlen zur vollen Stunde?", String(left), [String(60 - left), String(left + 5)], "60 − " + (60 - left) + " = " + left + " Minuten."),
      question("Wie viele Minuten liegen zwischen " + start + " und " + end + " Uhr?", String(total), [String(left), String(total + 10)], left + " bis zur vollen Stunde, dann noch " + after + "."),
      question("Dein Bus fährt in " + total + " Minuten. Du brauchst " + walk + " Minuten zur Haltestelle. Wie viele Minuten bleiben dir vor dem Losgehen?", String(total - walk), [String(total), String(total + walk)], total + " − " + walk + " = " + (total - walk) + " Minuten, ohne Zeitpuffer."));
  }
  if (id === "richtung") {
    const start = rng.int(0, 3), turn = (offset: number) => compass[(start + offset + 4) % 4];
    return pack("„Nie ohne Seife waschen“ gibt die Reihenfolge im Uhrzeigersinn an. Rechts geht es einen Schritt weiter, links einen zurück.",
      "N ↑     O →     S ↓     W ←", "Schau auf einer Karte nach Norden und bestimme, in welche Richtung deine Straße verläuft.",
      question("Du blickst nach " + turn(0) + ". Was liegt rechts von dir?", turn(1), [turn(2), turn(3)], "Im Uhrzeigersinn folgt auf " + turn(0) + " die Richtung " + turn(1) + "."),
      question("Welche Richtung liegt " + turn(0) + " gegenüber?", turn(2), [turn(3), turn(1)], "Eine halbe Drehung sind zwei Schritte im Merksatz."),
      question("Du gehst nach " + turn(1) + " und biegst zweimal links ab. Wohin gehst du jetzt?", turn(3), [turn(0), turn(2)], turn(1) + " → " + turn(0) + " → " + turn(3) + "."));
  }
  if (id === "preis") {
    const base = rng.int(12, 44) * 5, large = 2 * base + rng.pick([-15, 15]);
    const better = large < 2 * base;
    return pack("Vergleiche immer die gleiche Menge. Bei 250 g und 500 g reicht es, den Preis der kleinen Packung zu verdoppeln.",
      "250 g für 1,20 €   →   500 g für 2,40 €", "Vergleiche beim nächsten Einkauf zwei Packungsgrößen und prüfe dein Ergebnis am Kilopreis.",
      question("250 g kosten " + euro(base) + ". Was kosten zwei Packungen?", euro(base * 2), [euro(base * 3), euro(base + 25)], "Zwei Packungen ergeben 500 g für " + euro(base * 2) + "."),
      question("Was kostet ein Kilo bei " + euro(base) + " pro 250 g?", euro(4 * base), [euro(2 * base), euro(3 * base)], "Viermal 250 g sind 1 kg. Also viermal " + euro(base) + "."),
      question("250 g kosten " + euro(base) + ", 500 g kosten " + euro(large) + ". Welche Packung ist pro Kilo günstiger?", better ? "500 g" : "250 g", [better ? "250 g" : "500 g", "Gleich teuer"], "Für 500 g zahlst du mit zwei kleinen Packungen " + euro(base * 2) + ", mit einer großen " + euro(large) + "."));
  }
  if (id === "kalender") {
    const from = rng.int(0, 6), day = (offset: number) => weekdays[(from + offset + 7) % 7], plus = rng.int(1, 3);
    return pack("Streiche ganze Wochen. Für den Wochentag zählt nur der Rest.", "16 Tage = 2 Wochen + 2 Tage",
      "Sage für deinen nächsten Termin den Wochentag voraus und kontrolliere ihn im Kalender.",
      question("Heute ist " + day(0) + ". Welcher Tag ist in 14 Tagen?", day(0), [day(1), day(-1)], "Nach zwei ganzen Wochen ist wieder " + day(0) + "."),
      question("Es ist " + day(0) + ". Welcher Tag war vor acht Tagen?", day(-1), [day(0), day(1)], "Eine Woche zurück, dann noch einen Tag zurück."),
      question("Eine Bestellung kommt " + (21 + plus) + " Tage nach " + day(0) + " an. An welchem Wochentag kommt sie?", day(plus), [day(plus - 1), day(plus + 1)], "Drei Wochen und " + (plus === 1 ? "ein Tag" : plus + " Tage") + " ergeben " + day(plus) + "."));
  }
  const cups = rng.int(2, 5), amount = cups * 250;
  return pack("Ein Liter hat 1.000 Milliliter. Halbiere zweimal, um einen Viertelliter zu erhalten.", "1 l → 500 ml → 250 ml",
    "Schätze, wie viele Gläser Wasser in deine Flasche passen. Miss anschließend mit einem Glas nach.",
    question("Wie viele Milliliter sind ein Viertelliter?", "250 ml", ["125 ml", "500 ml"], "1.000 ÷ 4 = 250."),
    question("Wie viele Viertelliter passen in " + amount + " ml?", String(cups), [String(cups + 1), String(cups - 1)], amount + " ÷ 250 = " + cups + "."),
    question("Für ein Rezept brauchst du " + amount + " ml. Ein Glas mit 250 ml ist schon drin. Wie viel fehlt?", (amount - 250) + " ml", [amount + " ml", (amount + 250) + " ml"], amount + " − 250 = " + (amount - 250) + " ml."));
}
