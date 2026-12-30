import { buildGlossary, withEntryTerms, type Glossary } from "./glossary.ts";

export type QuickTerm = { name: string; aliases?: string[]; meaning: string; example: string; source: string; url: string };

export const QUICK_TERMS: QuickTerm[] = [
  { name: "Korrelation", meaning: "Eine Korrelation beschreibt, wie zwei Merkmale gemeinsam variieren. Daraus allein lässt sich keine Ursache ableiten.",
    example: "An heißen Tagen steigen Eisverkauf und Freibadbesuche oft gemeinsam. Mehr Eis zu verkaufen würde das Freibad aber kaum voller machen.",
    source: "Penn State · Korrelation und Regression", url: "https://online.stat.psu.edu/stat200/Lesson12" },
  { name: "Kausalität", meaning: "Kausalität bedeutet, dass eine Veränderung einer Größe eine Wirkung auf eine andere hat.",
    example: "Hitze kann sowohl die Nachfrage nach Eis als auch den Andrang im Freibad erhöhen. Sie erklärt die Korrelation zwischen beiden.",
    source: "Penn State · Studiendesign", url: "https://online.stat.psu.edu/stat200/Lesson01" },
  { name: "Regression", meaning: "Eine Regression beschreibt mit einem Modell, wie eine Zielgröße mit anderen Merkmalen zusammenhängt.",
    example: "Mit einer linearen Regression kannst du aus der Wohnfläche die erwartete Miete schätzen. Die tatsächliche Miete kann etwa wegen der Lage davon abweichen.",
    source: "Penn State · Korrelation und Regression", url: "https://online.stat.psu.edu/stat200/Lesson12" },
  { name: "Algorithmus", aliases: ["Algorithmen"], meaning: "Ein Algorithmus beschreibt in eindeutigen Schritten, wie sich eine Aufgabe lösen lässt.",
    example: "Um die größte Zahl einer Liste zu finden, merkst du dir die erste Zahl. Ersetze sie bei jedem größeren Wert. Nach dem letzten Vergleich hast du das Maximum.",
    source: "MDN · Algorithmus", url: "https://developer.mozilla.org/en-US/docs/Glossary/Algorithm" },
  { name: "Datenbank", meaning: "Eine Datenbank speichert Informationen geordnet, damit man gezielt darauf zugreifen und sie ändern kann.",
    example: "Ein Verein speichert Mitglieder und Trainingszeiten. Eine Abfrage liefert alle Mitglieder, die dienstags trainieren.",
    source: "MDN · Datenbank", url: "https://developer.mozilla.org/en-US/docs/Glossary/Database" },
  { name: "Rationalismus", meaning: "In der Erkenntnistheorie bezeichnet Rationalismus die Auffassung, dass wir zumindest manches Wissen allein durch Vernunft gewinnen können.",
    example: "Ein geometrischer Beweis kann für alle Dreiecke gelten, obwohl du nur ein einziges aufzeichnest.",
    source: "Stanford Encyclopedia of Philosophy", url: "https://plato.stanford.edu/entries/rationalism-empiricism/" },
  { name: "Perserreich", meaning: "Zur Zeit Alexanders des Großen regierte die Dynastie der Achämeniden ein Reich, das von Ägypten bis ins Indusgebiet reichte.",
    example: "Bei Issos traf Alexander auf den persischen Großkönig Dareios III. Der Sieg öffnete Alexander den Weg an die östliche Mittelmeerküste.",
    source: "Metropolitan Museum of Art · Achämeniden", url: "https://www.metmuseum.org/essays/the-achaemenid-persian-empire-550-330-b-c" },
  { name: "Dynastie", meaning: "Eine Dynastie ist eine Herrscherfamilie, aus der über mehrere Generationen die Regierenden hervorgehen.",
    example: "In China folgte auf die kurze Herrschaft der Qin die lange Zeit der Han. Der Familienname bezeichnet hier auch eine ganze Epoche.",
    source: "Metropolitan Museum of Art · Han", url: "https://www.metmuseum.org/essays/han-dynasty-206-b-c-220-a-d" },
  { name: "Senat", meaning: "Im antiken Rom berieten im Senat vor allem ehemalige Amtsträger über Staatsgeschäfte.",
    example: "Während der römischen Republik prägte der Senat die Außenpolitik. Unter den Kaisern verlor er an Einfluss.",
    source: "World History Encyclopedia · Römischer Senat", url: "https://www.worldhistory.org/Roman_Senate/" },
  { name: "Republik", meaning: "In einer Republik steht kein Monarch an der Staatsspitze. Wie viel Mitsprache die Bevölkerung hat, ist eine eigene Frage.",
    example: "Rom war zeitweise eine Republik. Frauen und versklavte Menschen hatten dort kein politisches Stimmrecht.",
    source: "Bundeszentrale für politische Bildung", url: "https://www.bpb.de/kurz-knapp/lexika/recht-a-z/323958/republik/" },
  { name: "Bürgerkrieg", meaning: "In einem Bürgerkrieg kämpfen organisierte Gruppen innerhalb eines Staates mit Waffen gegeneinander.",
    example: "Sie können um die Regierungsmacht kämpfen oder darüber streiten, ob sich ein Gebiet vom Staat abspalten darf.",
    source: "Bundeszentrale für politische Bildung", url: "https://www.bpb.de/kurz-knapp/lexika/das-junge-politik-lexikon/320022/buergerkrieg/" },
  { name: "Seidenstraße", meaning: "Die Seidenstraße war ein Netz von Handelswegen über Land und Meer, das weit entfernte Regionen verband.",
    example: "Ein Ballen Seide konnte unterwegs mehrfach den Besitzer wechseln. Über dieselben Wege verbreiteten sich Ideen, Techniken und Religionen.",
    source: "UNESCO · Seidenstraßen", url: "https://www.unesco.org/en/silk-roads/about-silk-roads" },
  { name: "Aufklärung", meaning: "Viele Denker der europäischen Aufklärung forderten, überlieferte Regeln mit dem eigenen Verstand zu prüfen.",
    example: "Wenn ein König sich auf seine Herkunft berief, fragten sie, warum die Geburt ihm das Recht geben sollte, über andere zu herrschen.",
    source: "Bundeszentrale für politische Bildung", url: "https://www.bpb.de/kurz-knapp/lexika/das-junge-politik-lexikon/319867/aufklaerung/" },
  { name: "Anforderung", meaning: "Eine Anforderung beschreibt ein Bedürfnis oder eine Eigenschaft, die eine Lösung erfüllen soll.",
    example: "Mitglieder sollen in der Vereins-App einen gebuchten Termin selbst absagen können. Wie der Knopf dafür aussieht, bleibt zunächst offen.",
    source: "IREB · Glossar", url: "https://cpre.ireb.org/en/downloads-and-resources/glossary" },
  { name: "API", aliases: ["Programmierschnittstelle"], meaning: "Eine Programmierschnittstelle legt fest, welche Informationen oder Funktionen ein Programm einem anderen zur Verfügung stellt und wie es sie aufrufen kann.",
    example: "Die Vereins-App fragt freie Termine für Dienstag ab. Sie bekommt eine Liste zurück, ohne selbst die Datenbank durchsuchen zu müssen.",
    source: "MDN · API", url: "https://developer.mozilla.org/en-US/docs/Glossary/API" },
  { name: "Verfassung", meaning: "Eine Verfassung enthält die Grundregeln eines Staates. Sie ordnet die staatliche Macht und legt häufig Grundrechte fest.",
    example: "Wer darf Gesetze beschließen? Welche Rechte darf auch eine Mehrheit im Parlament nicht einfach abschaffen? Solche Fragen regelt eine Verfassung.",
    source: "Bundeszentrale für politische Bildung", url: "https://www.bpb.de/kurz-knapp/lexika/das-junge-politik-lexikon/321303/verfassung/" },
  { name: "Gewaltenteilung", meaning: "Staatliche Macht wird auf mehrere Stellen verteilt, damit diese sich gegenseitig kontrollieren können.",
    example: "Das Parlament beschließt ein Gesetz. Eine Behörde wendet es an. Ein Gericht prüft auf Klage, ob die Behörde richtig entschieden hat.",
    source: "Bundeszentrale für politische Bildung", url: "https://www.bpb.de/kurz-knapp/lexika/lexikon-in-einfacher-sprache/249931/gewaltenteilung/" },
  { name: "Monarchie", meaning: "An der Spitze des Staates steht eine Monarchin oder ein Monarch. Wie weit die Macht dieses Amtes reicht, hängt von der Staatsordnung ab.",
    example: "In Schweden repräsentiert der König das Land. Die Regierung ist dem Parlament verantwortlich.",
    source: "Bundeszentrale für politische Bildung", url: "https://www.bpb.de/kurz-knapp/lexika/recht-a-z/522606/monarchie/" },
];

const cards = QUICK_TERMS.map(term => ({ id: "kurz-" + term.name.toLocaleLowerCase("de"), title: term.name, terms: term.aliases, archived: false, term }));
export const quickTerms = new Map(cards.map(card => [card.id, card.term]));
const index = buildGlossary(cards);

export function withQuickTerms(glossary: Glossary) {
  const critical = glossary.byKey.get("kritischer rationalismus");
  const extra = critical ? withEntryTerms(buildGlossary([{ id: critical.noteId, title: "", archived: false,
    terms: ["Kritische Rationalismus", "Kritischen Rationalismus", "Kritischem Rationalismus"] }]), index) : index;
  return withEntryTerms(glossary, extra);
}
