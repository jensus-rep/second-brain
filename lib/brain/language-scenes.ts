import { buildStep, shuffled, wordsInOrder, type LessonStep } from "./lesson.ts";
import type { Flashcard } from "./model.ts";
import { normalized, vocabularyOf, type Language } from "./vocabulary.ts";

// Match the actual sentences so edited or imported cards can use the same scenes.
// Each pair contrasts two intentions or gives both sides of a short exchange.
type Scene = [first: string, second: string, title: string, prompt: string, answer: 0 | 1, feedback: string, practice?: "dialog"];
const scenes: Record<Language, Scene[]> = {
  fr: [
    ["Bonjour", "Je m’appelle …", "Jemanden kennenlernen", "Ihr habt euch schon begrüßt. Wie sagst du jetzt deinen Namen?", 1, "„Je m’appelle“ bleibt gleich. Setze dahinter deinen eigenen Namen ein."],
    ["Vous habitez où", "J’habite à …", "Über den Wohnort sprechen", "Dein Gegenüber hat nach deinem Wohnort gefragt. Was antwortest du?", 1, "„Où“ fragt nach dem Ort. In der Antwort steht „à“ vor der Stadt.", "dialog"],
    ["Comment allez-vous", "Je vais bien, merci. Et vous", "Nach dem Befinden fragen", "Du möchtest zuerst wissen, wie es deinem Gegenüber geht.", 0, "Mit „Comment“ fragst du hier nach dem Befinden. „Et vous ?“ gibt die Frage zurück.", "dialog"],
    ["Merci beaucoup", "Je vous en prie", "Auf einen Dank reagieren", "Jemand bedankt sich bei dir. Was antwortest du höflich?", 1, "„Merci beaucoup“ ist der Dank. „Je vous en prie“ ist hier die Antwort darauf.", "dialog"],
    ["Salut", "Bonsoir", "Den passenden Gruß wählen", "Du triffst mittags einen guten Freund. Wie grüßt du ihn locker?", 0, "„Salut“ passt unter Freunden. „Bonsoir“ ist ein Abendgruß."],
    ["Comment vous appelez-vous", "Je viens …", "Name und Herkunft", "Die andere Person kennt deinen Namen. Wie fragst du höflich nach ihrem?", 0, "„Comment vous appelez-vous ?“ fragt nach dem Namen. „Je viens“ leitet deine Herkunft ein."],
    ["Je ne comprends pas", "Je ne sais pas", "Verstehen oder wissen?", "Du verstehst die Frage, kennst aber die Antwort nicht.", 1, "„Ne“ und „pas“ umschließen das Verb. „Sais“ gehört zu wissen, „comprends“ zu verstehen."],
    ["Pouvez-vous répéter, s’il vous plaît", "Pouvez-vous parler plus lentement", "Das Tempo bestimmen", "Du brauchst denselben Satz noch einmal. Wie bittest du um Wiederholung?", 0, "„Pouvez-vous“ eröffnet die Bitte. „Répéter“ sagt, was du brauchst."],
    ["Comment ça s’écrit", "Comment ça se prononce", "Schrift und Klang", "Du siehst ein neues Wort und möchtest es hören.", 1, "Beide Fragen beginnen mit „Comment ça“. Erst der Schluss verrät, ob du nach Schrift oder Klang fragst."],
    ["Pouvez-vous donner un exemple", "Pouvez-vous l’écrire", "Um Hilfe bitten", "Du hast die Regel gehört. Jetzt möchtest du ein Beispiel.", 0, "Nach „Pouvez-vous“ folgt die Handlung. „Donner un exemple“ heißt „ein Beispiel geben“."],
    ["Qu’est-ce que ça veut dire", "Comment dit-on …", "Ein Wort erfragen", "Du hörst ein unbekanntes französisches Wort. Wie fragst du nach der Bedeutung?", 0, "„Ça“ verweist auf das Wort, das du gerade gehört hast."],
    ["J’apprends le français", "Est-ce que c’est correct", "Den eigenen Satz prüfen", "Du hast einen Satz ausprobiert. Wie fragst du, ob er stimmt?", 1, "„Est-ce que“ macht aus der Aussage eine Frage, auf die man mit Ja oder Nein antworten kann."],
    ["C’est un livre", "C’est une maison", "Dinge benennen", "Du zeigst auf ein Haus. Was sagst du?", 1, "„C’est“ bleibt gleich. Lerne den Artikel gleich mit dem Wort, also „un livre“ und „une maison“."],
    ["Elle parle français", "Ils parlent français", "Eine Person oder mehrere?", "Du sprichst über eine Frau. Welcher Satz passt?", 0, "„Parle“ und „parlent“ klingen hier gleich. Hör auf das erste Wort."],
    ["Où est-ce que vous travaillez", "Je travaille au bureau", "Am Arbeitsplatz", "Jemand fragt, wo du arbeitest. Wie antwortest du?", 1, "„Où“ fragt nach dem Ort. „Au bureau“ heißt „im Büro“.", "dialog"],
    ["À quelle heure est-ce que vous vous levez", "Je me lève à sept heures", "Morgens aufstehen", "Wie fragst du nach der Uhrzeit, zu der jemand aufsteht?", 0, "„À quelle heure“ fragt nach der Uhrzeit. Die Antwort beginnt hier mit „Je me lève“.", "dialog"],
    ["Je suis à Paris", "Je travaille en Allemagne", "Stadt oder Land?", "Du bist gerade in Paris. Wie sagst du das?", 0, "Bei der Stadt Paris steht „à“, beim Land Allemagne steht „en“."],
    ["Je me lave", "Je me couche à dix heures du soir", "Morgens und abends", "Es ist spät und du erzählst, wann du ins Bett gehst.", 1, "„Je me“ kennst du schon. Achte auf das Verb danach. „Lave“ gehört zum Waschen, „couche“ zum Hinlegen."],
  ],
  id: [
    ["Halo", "Nama saya …", "Jemanden kennenlernen", "Ihr habt euch begrüßt. Wie stellst du dich jetzt vor?", 1, "„Nama saya“ bedeutet „mein Name“. Dein Name folgt direkt, ohne ein Wort für „ist“."],
    ["Apa kabar", "Baik, terima kasih", "Nach dem Befinden fragen", "Du beginnst das Gespräch und möchtest wissen, wie es der Person geht.", 0, "„Apa kabar?“ eröffnet den Austausch. „Baik“ bedeutet hier „gut“.", "dialog"],
    ["Terima kasih, Pak", "Sama-sama", "Auf einen Dank reagieren", "Jemand bedankt sich bei dir. Was antwortest du?", 1, "„Sama-sama“ ist die Antwort auf einen Dank.", "dialog"],
    ["Saya dari …", "Saya tinggal di …", "Herkunft und Wohnort", "Wie sagst du, woher du kommst?", 0, "„Dari“ gibt die Herkunft an. „Tinggal di“ sagt, wo du wohnst."],
    ["Selamat pagi", "Sampai jumpa", "Kommen und gehen", "Am Ende eures Gesprächs verabschiedest du dich.", 1, "„Selamat pagi“ ist ein Morgengruß. Mit „Sampai jumpa“ verabschiedest du dich."],
    ["Bisa diulangi", "Bisa bicara lebih pelan", "Das Tempo bestimmen", "Es ging zu schnell. Bitte um langsameres Sprechen.", 1, "„Bisa“ beginnt beide Bitten. „Lebih pelan“ heißt hier „langsamer“."],
    ["Bisa memberi contoh", "Bisa ditulis", "Um Hilfe bitten", "Wie bittest du um ein Beispiel?", 0, "„Contoh“ ist das Beispiel. „Ditulis“ bedeutet „aufgeschrieben werden“."],
  ],
};

function matches(pattern: string, text: string) {
  return pattern.endsWith("…") ? normalized(text).startsWith(normalized(pattern) + " ") : normalized(text) === normalized(pattern);
}
function sceneFor(cards: Flashcard[], language: Language) {
  const phrases = cards.map(card => vocabularyOf(card)?.satz ?? "");
  for (const scene of scenes[language]) {
    const first = phrases.findIndex(text => matches(scene[0], text)), second = phrases.findIndex(text => matches(scene[1], text));
    if (first >= 0 && second >= 0 && first !== second) return { scene, pair: [cards[first], cards[second]] };
  }
}

/** Prefer a meaningful pair. Leave a lone new sentence on its own. */
export function nextPair(fresh: Flashcard[], language: Language) {
  return sceneFor(fresh, language)?.pair ?? fresh.slice(0, 2);
}

export function sceneLesson(cards: Flashcard[], language: Language) {
  const match = sceneFor(cards, language), scene = match?.scene;
  const ordered = match?.pair ?? cards;
  const items = ordered.map(card => {
    const word = vocabularyOf(card)!;
    return { phrase: { text: word.satz, meaning: word.bedeutung ?? card.question }, word };
  });
  const title = scene?.[2];
  const sound = scene?.[0] === "Bonjour" ? "Hör auf das „on“. Es klingt durch die Nase, das n hörst du nicht einzeln." : undefined;
  const steps: LessonStep[] = items.map(({ phrase, word }, index) => ({
    kind: "repeat", phrase, scene: word.situation || title,
    hint: !scene ? word.hinweis : index === 0 ? sound : undefined,
  }));
  const phrases = items.map(item => item.phrase);
  const target = (phrase: typeof phrases[number], mode: "listen" | "respond" | "build") =>
    ({ cardId: ordered[phrases.indexOf(phrase)].id, mode });
  if (scene) {
    const [, , , prompt, answer, feedback, practice] = scene;
    steps.push({ kind: "respond", prompt, answer: phrases[answer], choices: shuffled(phrases, prompt), feedback, target: target(phrases[answer], "respond") });
    if (practice === "dialog") {
      steps.push({ kind: "dialog", lines: phrases.map((phrase, index) => ({ ...phrase, who: index === answer ? "Du" : "Gegenüber" })) });
      return { title, steps };
    }
  } else if (phrases.length === 2 && normalized(phrases[0].text) !== normalized(phrases[1].text) && phrases[0].meaning !== phrases[1].meaning) {
    const [answer] = shuffled(phrases, phrases[0].text);
    const choices = shuffled(phrases, answer.text + language);
    const [listen] = shuffled([true, false], phrases[1].meaning);
    if (listen) steps.push({ kind: "listen", phrase: answer, choices: choices.map(choice => choice.meaning), target: target(answer, "listen") });
    else steps.push({ kind: "respond", prompt: answer.meaning, answer, choices, feedback: answer.meaning, target: target(answer, "respond") });
  }
  const built = phrases.find(phrase => {
    const words = wordsInOrder(phrase.text);
    return words.length >= 2 && words.length <= 7 && new Set(words).size > 1;
  });
  if (built) steps.push({ ...buildStep(built), target: target(built, "build") });
  return { title, steps };
}
