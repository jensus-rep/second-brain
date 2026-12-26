import { createRng, type Figure, type Rng, type ThinkingTask } from "./thinking-core.ts";

// Riddles whose only solution is proven by trying out every possibility.

const cap = (text: string) => text[0].toUpperCase() + text.slice(1);
const listed = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(", ")} und ${items.at(-1)}` : items[0] ?? "";
const COUNT = ["keine", "eine", "zwei", "drei", "vier", "fünf"];

// --- Ausreißer ----------------------------------------------------------------

type Attr = "shape" | "count" | "fill" | "side";
type Figures = Required<Figure>[];
const VALUES: Record<Attr, readonly (string | number)[]> = { shape: ["kreis", "quadrat", "dreieck"], count: [1, 2, 3], fill: ["leer", "grau", "voll"], side: ["oben", "rechts", "unten", "links"] };
const ATTRS: Attr[] = ["shape", "count", "fill", "side"];
const LABEL: Record<Attr, string> = { shape: "Form", count: "Anzahl", fill: "Füllung", side: "Markierung" };
const NAME: Record<string, string> = { kreis: "Kreis", quadrat: "Quadrat", dreieck: "Dreieck", leer: "leer", grau: "grau", voll: "schwarz", oben: "oben", rechts: "rechts", unten: "unten", links: "links", 1: "eins", 2: "zwei", 3: "drei" };
const figureKey = (figure: Figure) => ATTRS.map(attr => figure[attr]).join("|");

/** Whether one value of `a` always comes with the same value of `b`, with at least two different pairs. */
function linked(figures: Figure[], a: Attr, b: Attr): boolean {
  const pairs = new Map<unknown, unknown>();
  for (const figure of figures) if (pairs.has(figure[a]) ? pairs.get(figure[a]) !== figure[b] : (pairs.set(figure[a], figure[b]), false)) return false;
  return pairs.size > 1 && new Set(pairs.values()).size > 1;
}
/** Every figure that some rule would single out: one value shared by all others, a value only it has, or a link between two features it alone breaks. */
export function outliers(figures: Figure[], attrs: Attr[] = ATTRS): Set<number> {
  const found = new Set<number>();
  for (const [index, figure] of figures.entries()) {
    const others = figures.filter((_, at) => at !== index);
    for (const a of attrs) {
      if (!others.some(other => other[a] === figure[a])) found.add(index);
      for (const b of attrs) if (a !== b && linked(others, a, b) && !linked(figures, a, b)) found.add(index);
    }
  }
  return found;
}

export function outlierTask(seed: string, level: number): ThinkingTask {
  const rng = createRng(seed), size = level <= 3 ? 5 : 6;
  // One shared feature first, later a link between two features; more features vary on higher levels.
  const link = level >= 9 || level >= 5 && rng.chance(level >= 7 ? .8 : .55), attrs: Attr[] = level >= 3 ? ATTRS : ["shape", "count", "fill"];
  const odd = size - 1;
  for (let attempt = 0; ; attempt++) {
    const [a, b] = rng.shuffle(attrs), values = (attr: Attr) => rng.shuffle(VALUES[attr]);
    const [a1, a2] = values(a), [b1, b2] = values(b), others = attrs.filter(attr => attr !== a && attr !== b);
    // On the first levels the remaining features stay calm: they take only two values.
    const pool = Object.fromEntries(attrs.map(attr => [attr, values(attr).slice(0, level <= 2 ? 2 : 3)])) as Record<Attr, (string | number)[]>;
    const figures = Array.from({ length: size }, (_, index) => {
      const own: Partial<Record<Attr, string | number>> = Object.fromEntries(others.map(attr => [attr, rng.pick(pool[attr])]));
      if (link) { own[a] = index < 3 ? a1 : a2; own[b] = index < 3 || index === odd ? b1 : b2; }
      else { own[a] = index === odd ? a2 : a1; own[b] = rng.pick(pool[b]); }
      return { shape: own.shape, count: own.count, fill: own.fill, side: own.side ?? null } as Figures[number];
    });
    const found = outliers(figures, attrs);
    if (new Set(figures.map(figureKey)).size < size || found.size !== 1 || !found.has(odd)) { if (attempt < 4000) continue; throw new Error("Kein eindeutiger Ausreißer."); }
    const ids = "abcdef", shuffled = rng.shuffle(figures), at = shuffled.indexOf(figures[odd]), letter = ids[at].toUpperCase();
    const say = (attr: Attr, value: string | number) => `${LABEL[attr]} ${NAME[String(value)]}`;
    const rest = others.filter(attr => attr !== a && attr !== b);
    const steps = link
      ? [`${LABEL[a]} und ${LABEL[b]} gehören zusammen: ${say(a, a1)} kommt immer mit ${say(b, b1)}, ${say(a, a2)} immer mit ${say(b, b2)}.`, `Nur Figur ${letter} bricht die Regel: ${say(a, a2)}, aber ${say(b, b1)}.`]
      : [`Bei der ${LABEL[a]} haben alle anderen dasselbe: ${NAME[String(a1)]}.`, `Nur Figur ${letter} hat ${say(a, a2)}.`];
    if (rest.length || !link) steps.push(`${listed((link ? rest : attrs.filter(attr => attr !== a)).map(attr => LABEL[attr]))}: Hier gibt es keine Regel, das lenkt nur ab.`);
    return { id: seed, family: "ausreisser", level, prompt: "Welche Figur passt nicht zu den anderen?",
      answer: { kind: "choice", options: shuffled.map((figure, index) => ({ id: ids[index], figure })), correct: ids[at] },
      tools: ["gemeinsamkeit", "merkmale-trennen"], hint: link ? `Achte auf zwei Merkmale zugleich: Welche ${LABEL[a]} kommt mit welcher ${LABEL[b]} vor?` : `Vergleiche nur ein Merkmal, zum Beispiel ${LABEL[a]}.`,
      steps, seconds: 35 + level * 6 };
  }
}

// --- Wer lügt? ----------------------------------------------------------------

const PEOPLE = ["Alex", "Bea", "Cem", "Dana", "Emil", "Fiona", "Hanno"];
const STORIES = [
  { intro: "Jemand hat den letzten Keks gegessen.", ask: "Wer hat den Keks gegessen?" },
  { intro: "Jemand hat das Fenster offen gelassen.", ask: "Wer hat das Fenster offen gelassen?" },
  { intro: "Jemand hat heimlich den Kuchen gebacken.", ask: "Wer hat den Kuchen gebacken?" },
  { intro: "Jemand hat den Schlüssel eingesteckt.", ask: "Wer hat den Schlüssel?" },
  { intro: "Jemand hat die Überraschung verraten.", ask: "Wer hat sie verraten?" },
];
export type Claim = { kind: "ist" | "nicht"; who: number } | { kind: "oder"; who: number; other: number } | { kind: "luegt" | "wahr"; who: number };
/** Who speaks the truth if `culprit` did it. A claim about another speaker looks at what that one says. */
export function truths(claims: Claim[], culprit: number): boolean[] {
  const direct = claims.map(claim => claim.kind === "ist" ? claim.who === culprit : claim.kind === "nicht" ? claim.who !== culprit : claim.kind === "oder" ? claim.who === culprit || claim.other === culprit : null);
  return claims.map((claim, index) => direct[index] ?? (claim.kind === "wahr" ? direct[claim.who]! : !direct[claim.who]!));
}
export const suspects = (claims: Claim[], honest: number) => claims.map((_, person) => person).filter(person => truths(claims, person).filter(Boolean).length === honest);

export function truthTask(seed: string, level: number): ThinkingTask {
  const rng = createRng(seed), n = level <= 3 ? 3 : level <= 7 ? 4 : 5, names = rng.shuffle(PEOPLE).slice(0, n), story = rng.pick(STORIES);
  const honest = level <= 2 ? 1 : level <= 4 ? rng.pick([1, n - 1]) : rng.int(1, n - 1);
  const claim = (speaker: number): Claim => {
    const roll = rng.next(), someone = () => rng.pick(names.map((_, index) => index).filter(index => index !== speaker));
    if (level >= 5 && roll < .25) return { kind: rng.chance(.75) ? "luegt" : "wahr", who: someone() };
    if (level >= 4 && roll < .45) { const who = someone(); return { kind: "oder", who, other: rng.pick(names.map((_, index) => index).filter(index => index !== speaker && index !== who)) }; }
    return roll < .75 ? { kind: "nicht", who: rng.chance(.4) ? speaker : someone() } : { kind: "ist", who: someone() };
  };
  let claims: Claim[] = [], tries = 0;
  const about = (item: Claim) => item.kind === "luegt" || item.kind === "wahr";
  do claims = names.map((_, speaker) => claim(speaker));
  while (tries++ < 5000 && (suspects(claims, honest).length !== 1
    // A claim about a speaker needs that speaker to say something about the matter itself.
    || claims.some(item => about(item) && about(claims[item.who])) || level >= 6 && !claims.some(about)
    || new Set(claims.map(item => JSON.stringify(item))).size < n));
  const [culprit] = suspects(claims, honest);
  const say = (item: Claim, speaker: number) => item.kind === "ist" ? `Es war ${names[item.who]}.` : item.kind === "nicht" ? item.who === speaker ? "Ich war es nicht." : `${names[item.who]} war es nicht.`
    : item.kind === "oder" ? `Es war ${names[item.who]} oder ${names[item.other]}.` : item.kind === "luegt" ? `${names[item.who]} lügt.` : `${names[item.who]} sagt die Wahrheit.`;
  const rule = honest === 1 ? "Nur eine Aussage ist wahr." : honest === n - 1 ? "Nur eine Aussage ist falsch." : `Genau ${COUNT[honest]} Aussagen sind wahr.`;
  const check = (person: number) => {
    const right = truths(claims, person).flatMap((value, index) => value ? [names[index]] : []);
    return `Angenommen, es war ${names[person]}: ${right.length ? `Dann ${right.length === 1 ? "sagt nur" : "sagen"} ${listed(right)} die Wahrheit` : "Dann sagt niemand die Wahrheit"}, also ${COUNT[right.length]}. ${person === culprit ? "Das passt." : "Das passt nicht."}`;
  };
  const ids = "abcde";
  return { id: seed, family: "wahrheit", level, prompt: `${story.intro} ${rule} ${story.ask}`,
    visual: { kind: "statements", items: claims.map((item, speaker) => `${names[speaker]}: „${say(item, speaker)}“`) },
    answer: { kind: "choice", options: names.map((text, index) => ({ id: ids[index], text })), correct: ids[culprit] },
    tools: ["annehmen-pruefen"], hint: `Nimm eine Person an und zähle, wie viele Aussagen dann wahr sind. Es müssen genau ${COUNT[honest]} sein.`,
    steps: [...names.map((_, person) => person).filter(person => person !== culprit).map(check), check(culprit)], seconds: 60 + level * 10 };
}

// --- Zahlenschloss ------------------------------------------------------------

type Hint = { guess: number[]; placed: number; moved: number };
export function rate(code: number[], guess: number[]): Pick<Hint, "placed" | "moved"> {
  const placed = guess.filter((digit, index) => code[index] === digit).length;
  return { placed, moved: guess.filter(digit => code.includes(digit)).length - placed };
}
const fits = (code: number[], hint: Hint) => { const { placed, moved } = rate(code, hint.guess); return placed === hint.placed && moved === hint.moved; };
/** All codes of different digits from 1 to `highest`. */
function allCodes(length: number, highest: number): number[][] {
  const digits = Array.from({ length: highest }, (_, index) => index + 1);
  let codes: number[][] = [[]];
  for (let index = 0; index < length; index++) codes = codes.flatMap(code => digits.filter(digit => !code.includes(digit)).map(digit => [...code, digit]));
  return codes;
}
export const openCodes = (length: number, highest: number, hints: Hint[]) => allCodes(length, highest).filter(code => hints.every(hint => fits(code, hint)));

function lock(rng: Rng, length: number, highest: number, level: number): { code: number[]; hints: Hint[] } {
  const codes = allCodes(length, highest), code = rng.pick(codes), wanted = level <= 2 ? 3 : level <= 5 ? 4 : 5;
  for (;;) {
    let left = codes;
    const hints: Hint[] = [];
    const guesses = rng.shuffle(codes).filter(guess => rate(code, guess).placed < length).map(guess => ({ guess, ...rate(code, guess) }));
    // Easy locks start with a clear miss; later ones never give one away.
    const miss = guesses.findIndex(hint => hint.placed + hint.moved === 0);
    if (level <= 5 && miss >= 0) guesses.unshift(...guesses.splice(miss, 1));
    for (const hint of guesses) {
      if (hint.placed + hint.moved === 0 && (hints.length || level >= 6)) continue;
      const rest = left.filter(item => fits(item, hint));
      if (rest.length === left.length) continue;
      hints.push(hint); left = rest;
      if (left.length === 1 || hints.length === wanted) break;
    }
    if (left.length !== 1) continue;
    for (const hint of [...hints]) { const others = hints.filter(item => item !== hint); if (codes.filter(item => others.every(other => fits(item, other))).length === 1) hints.splice(hints.indexOf(hint), 1); }
    if (hints.length >= 2) return { code, hints };
  }
}

export function codeTask(seed: string, level: number): ThinkingTask {
  const rng = createRng(seed), length = level <= 2 ? 2 : 3, highest = level <= 2 ? 5 : level <= 4 ? 6 : level <= 7 ? 7 : 9;
  const { code, hints } = lock(rng, length, highest, level), value = Number(code.join(""));
  const rows = hints.map(({ guess, placed, moved }) => [guess.join(" "), String(placed), String(moved)]);
  const misses = hints.filter(hint => !hint.placed && !hint.moved);
  const left = hints.map((_, index) => openCodes(length, highest, hints.slice(0, index + 1)).length);
  return { id: seed, family: "codes", level, prompt: `Welche ${length === 2 ? "zwei" : "drei"} Ziffern öffnen das Schloss? Alle sind verschieden und liegen zwischen 1 und ${highest}.`,
    visual: { kind: "table", caption: "Bisherige Versuche und wie viele Ziffern passen", head: ["Versuch", "am richtigen Platz", "am falschen Platz"], rows },
    answer: { kind: "number", value, decimals: 0 }, tools: ["ausschliessen", "annehmen-pruefen"],
    hint: misses.length ? `Im Versuch ${misses[0].guess.join(" ")} passt nichts. Streiche diese Ziffern überall.` : "Beginne mit dem Versuch, der am meisten verrät, und streiche alles, was nicht dazu passt.",
    steps: [
      ...(misses.length ? [`${misses.map(hint => hint.guess.join(" ")).join(" und ")} ohne Treffer: Diese Ziffern kommen nicht vor.`] : []),
      `Jeder Versuch schließt Möglichkeiten aus: Nach und nach bleiben ${left.join(", dann ")} übrig.`,
      ...hints.filter(hint => hint.placed + hint.moved).map(hint => `Probe mit ${hint.guess.join(" ")}: ${cap(describeHits(code, hint))}.`),
      `Der Code ist ${code.join(" ")}.`,
    ], seconds: 70 + level * 14 };
}
function describeHits(code: number[], { guess }: Hint): string {
  const placed = guess.filter((digit, index) => code[index] === digit), moved = guess.filter((digit, index) => code[index] !== digit && code.includes(digit));
  return [placed.length && `${listed(placed.map(String))} ${placed.length > 1 ? "stehen" : "steht"} richtig`, moved.length && `${listed(moved.map(String))} ${moved.length > 1 ? "gehören" : "gehört"} an einen anderen Platz`].filter(Boolean).join(", ");
}
