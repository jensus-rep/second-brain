import { createRng, type ThinkingTask } from "./thinking-core.ts";

// Situational judgement in the style of assessment centres. Written by hand:
// each option carries its own reason, so the explanation teaches the judgement.
type Scenario = { id: string; level: 1 | 2 | 3; situation: string; best: number; options: [string, string][]; tools: string[] };

export const SCENARIOS: Scenario[] = [
  { id: "s-hilfe", level: 1, tools: ["erwartungen-klaeren"], best: 2,
    situation: "Eine Kollegin bittet dich um Hilfe bei einer dringenden Aufgabe. Du selbst musst in zwei Stunden etwas Wichtiges abgeben.",
    options: [
      ["Du lässt alles liegen und hilfst sofort.", "Hilfsbereit, aber dein eigener Termin gerät in Gefahr, ohne dass jemand davon weiß."],
      ["Du lehnst ab, ohne viel zu erklären.", "Schützt deine Zeit, wirkt aber abweisend und lässt sie ohne Lösung stehen."],
      ["Du fragst, was genau gebraucht wird und bis wann, und bietest einen festen Zeitpunkt nach deiner Abgabe an.", "Du klärst die Erwartungen und findest einen Weg, der beiden Aufgaben gerecht wird."],
      ["Du sagst zu und hoffst, dass du beides schaffst.", "Klingt freundlich, erzeugt aber eine Zusage, die du womöglich nicht halten kannst."],
    ] },
  { id: "s-kritik", level: 1, tools: ["deeskalation", "erst-verstehen"], best: 1,
    situation: "In einer Besprechung kritisiert ein Kollege vor allen scharf deinen Bericht.",
    options: [
      ["Du hältst sofort dagegen und zeigst die Schwächen in seiner Arbeit auf.", "Ein Gegenangriff macht aus einer Sachfrage einen persönlichen Streit."],
      ["Du bleibst ruhig, fragst nach den konkreten Punkten und bietest an, die Details im Anschluss zu klären.", "Du nimmst die Schärfe heraus, holst die Sachpunkte auf den Tisch und verlagerst die Klärung an einen besseren Ort."],
      ["Du sagst nichts und beschwerst dich später bei deiner Führungskraft.", "Der Konflikt bleibt ungelöst, und der Kollege erfährt nie, was dich gestört hat."],
      ["Du entschuldigst dich sofort für alle Fehler, auch wenn du die Kritik nicht nachvollziehen kannst.", "Vorschnelles Zugeben verhindert eine sachliche Klärung und schwächt deine Position."],
    ] },
  { id: "s-fehler", level: 1, tools: ["verantwortung"], best: 3,
    situation: "Du bemerkst einen Fehler von dir in einer Kalkulation, die schon an mehrere Leute verschickt wurde.",
    options: [
      ["Du hoffst, dass es niemand bemerkt.", "Fällt der Fehler später auf, ist der Schaden größer und das Vertrauen beschädigt."],
      ["Du schickst still eine korrigierte Fassung ohne Hinweis.", "Niemand weiß, welche Fassung gilt. Wer schon mit den alten Zahlen arbeitet, rechnet falsch weiter."],
      ["Du suchst zuerst, wer dir die falschen Zahlen geliefert hat.", "Die Schuldfrage hilft den Betroffenen jetzt nicht weiter."],
      ["Du informierst sofort alle Empfänger, nennst die Korrektur und sagst, wie du so etwas künftig vermeidest.", "Offen, schnell und lösungsorientiert: So begrenzt du den Schaden und gewinnst Vertrauen."],
    ] },
  { id: "s-trauer", level: 1, tools: ["perspektive"], best: 0,
    situation: "Ein Kollege ist nach einem Todesfall in seiner Familie zurück im Büro und wirkt abwesend.",
    options: [
      ["Du sprichst ihm kurz und ehrlich dein Beileid aus, bietest Unterstützung an und überlässt ihm, wie viel er erzählen möchte.", "Anteilnahme ohne Druck: Er entscheidet selbst, was er braucht."],
      ["Du meidest das Thema, um ihn nicht zu belasten.", "Gut gemeint, kann aber wie Gleichgültigkeit wirken."],
      ["Du fragst ausführlich nach, was passiert ist.", "Das kann ihn überfordern. Er sollte selbst bestimmen, was er teilt."],
      ["Du nimmst ihm ungefragt Aufgaben ab.", "Hilfsbereit, aber womöglich will er gerade durch Arbeit Halt finden. Besser fragen."],
    ] },
  { id: "s-still", level: 2, tools: ["perspektive"], best: 2,
    situation: "Ein neues Teammitglied sagt in Besprechungen kaum etwas.",
    options: [
      ["Du forderst die Person in der Runde auf, sich mehr einzubringen.", "Vor allen angesprochen zu werden, setzt sie eher unter Druck."],
      ["Du wartest ab, das gibt sich mit der Zeit.", "Kann klappen, aber du verschenkst die Chance, ihr den Einstieg zu erleichtern."],
      ["Du fragst sie unter vier Augen, wie sie ankommt, und bittest sie gezielt um ihre Meinung zu einem Thema, das sie gut kennt.", "Du verstehst ihre Lage und schaffst einen leichten Einstieg, in dem sie sich sicher fühlt."],
      ["Du meldest der Führungskraft, dass die Person nicht ins Team passt.", "Ein vorschnelles Urteil, ohne die Gründe zu kennen."],
    ] },
  { id: "s-streit", level: 2, tools: ["erwartungen-klaeren", "erst-verstehen"], best: 3,
    situation: "Du leitest ein Projekt. Zwei Kollegen streiten immer wieder darüber, wer wofür zuständig ist, und das Projekt leidet darunter.",
    options: [
      ["Du übernimmst die strittigen Aufgaben selbst.", "Löst den Streit nicht und überlastet dich."],
      ["Du sprichst mit beiden einzeln und gibst jedem ein wenig recht.", "Beruhigt kurz, aber die Zuständigkeiten bleiben unklar."],
      ["Du wartest, bis sie sich von selbst einigen.", "Der Streit schadet weiter dem Projekt."],
      ["Du holst beide an einen Tisch, lässt jeden seine Sicht schildern und hältst die Zuständigkeiten gemeinsam schriftlich fest.", "Beide werden gehört, und eine klare Vereinbarung beseitigt die Ursache des Streits."],
    ] },
  { id: "s-kunde", level: 2, tools: ["deeskalation"], best: 1,
    situation: "Ein Kunde ruft wütend an, weil eine Lieferung zu spät ist. Du selbst hast die Verzögerung nicht verursacht.",
    options: [
      ["Du erklärst, dass eine andere Abteilung schuld ist.", "Für den Kunden zählt die Lösung, nicht die Abteilung. Das wirkt wie Abschieben."],
      ["Du erkennst seinen Ärger an, nimmst die Fakten auf und sagst einen konkreten nächsten Schritt mit Zeitpunkt zu.", "Erst das Gefühl anerkennen, dann sachlich und verbindlich weitermachen: So beruhigt sich das Gespräch."],
      ["Du bittest ihn, sich zu beruhigen, sonst beendest du das Gespräch.", "Eine Drohung heizt die Lage meist weiter an."],
      ["Du bietest sofort einen Rabatt an, um das Gespräch schnell zu beenden.", "Das Problem bleibt ungelöst, und ein Rabatt ist vielleicht gar nicht deine Entscheidung."],
    ] },
  { id: "s-auslastung", level: 2, tools: ["erwartungen-klaeren", "ich-botschaft"], best: 0,
    situation: "Deine Führungskraft gibt dir eine weitere Aufgabe, obwohl du schon voll ausgelastet bist.",
    options: [
      ["Du zeigst offen deine aktuelle Auslastung und fragst, was Vorrang hat oder was sich verschieben lässt.", "Transparent und lösungsorientiert: Die Führungskraft kann gut entscheiden."],
      ["Du nimmst an und machst Überstunden.", "Geht kurzfristig, führt auf Dauer aber zu Überlastung, und niemand erfährt davon."],
      ["Du lehnst ab, weil du keine Zeit hast.", "Ehrlich, aber ohne Lösungsangebot wirkt es wie Verweigerung."],
      ["Du nimmst an und lässt dafür still andere Aufgaben liegen.", "Andere verlassen sich auf diese Aufgaben. Das böse Erwachen kommt später."],
    ] },
  { id: "s-verspaetung", level: 2, tools: ["ich-botschaft", "erst-verstehen"], best: 2,
    situation: "Ein Kollege liefert seine Zuarbeit regelmäßig zu spät. Dadurch verzögert sich deine eigene Arbeit.",
    options: [
      ["Du sprichst es in der großen Teamrunde an.", "Vor allen bloßgestellt, geht er eher in die Verteidigung."],
      ["Du gehst direkt zur Führungskraft.", "Ohne vorheriges Gespräch fühlt er sich übergangen."],
      ["Du sprichst ihn unter vier Augen an: was du beobachtest, was es für dich bedeutet, was du dir wünschst, und fragst, was ihn aufhält.", "Eine Ich-Botschaft ohne Vorwurf, dazu echtes Interesse an der Ursache."],
      ["Du nennst ihm künftig heimlich frühere Termine.", "Ein Trick, der das eigentliche Problem nicht löst und Vertrauen kostet, wenn er auffliegt."],
    ] },
  { id: "s-idee", level: 3, tools: ["erst-verstehen", "perspektive"], best: 1,
    situation: "Das Team lehnt deinen Vorschlag ab, obwohl du überzeugt bist, dass er besser ist.",
    options: [
      ["Du ziehst dich zurück und bringst dich bei dem Thema nicht mehr ein.", "Das Team verliert deinen Beitrag, und der Ärger bleibt."],
      ["Du fragst nach den Gründen, nimmst die Bedenken ernst, schlägst vielleicht einen kleinen Test vor und trägst die Entscheidung dann mit.", "Du verstehst die Einwände, hältst die Tür für Belege offen und bleibst teamfähig."],
      ["Du setzt deinen Vorschlag trotzdem in deinem Bereich um.", "Untergräbt die gemeinsame Entscheidung und das Vertrauen."],
      ["Du kommst in jeder Besprechung wieder darauf zurück.", "Ermüdet das Team und schwächt deine Glaubwürdigkeit."],
    ] },
  { id: "s-gruppe", level: 3, tools: ["deeskalation", "perspektive"], best: 3,
    situation: "In einer Gruppenübung im Assessment-Center redet ein Teilnehmer ständig und unterbricht die anderen.",
    options: [
      ["Du wirst lauter und setzt deine eigene Lösung durch.", "Du verstärkst das Problem. Beobachtet wird gerade, wie du mit anderen zusammenarbeitest."],
      ["Du hältst dich bis zum Ende zurück.", "Du bleibst unsichtbar, und die Gruppe kommt nicht voran."],
      ["Du kritisierst den Teilnehmer offen vor der Gruppe.", "Das bringt einen Konflikt in die Runde, der niemandem hilft."],
      ["Du schlägst eine Struktur vor (Zeitplan, Reihenfolge der Beiträge), beziehst ruhige Teilnehmer ein und fasst Zwischenstände zusammen.", "Du lenkst die Gruppe sachlich, ohne jemanden anzugreifen. Das ist echte Führung."],
    ] },
  { id: "s-vertraulich", level: 3, tools: ["verantwortung", "perspektive"], best: 2,
    situation: "Eine Kollegin hat dir vertraulich erzählt, dass sie kündigen will. Nun fragt dich deine Führungskraft, ob du von Wechselgedanken im Team weißt.",
    options: [
      ["Du erzählst, was du weißt. Die Führungskraft hat ein Recht darauf.", "Du brichst das Vertrauen der Kollegin. Es ist ihre Entscheidung, wann sie es sagt."],
      ["Du sagst, du weißt nichts.", "Eine Lüge, die dir später schaden kann."],
      ["Du sagst, dass du Persönliches, das man dir anvertraut, nicht weitergibst, und ermutigst die Kollegin, selbst das Gespräch zu suchen.", "Du bleibst ehrlich und vertrauenswürdig gegenüber beiden Seiten."],
      ["Du machst eine vielsagende Andeutung.", "Halb verraten ist auch verraten, und es wirkt unehrlich."],
    ] },
];

/** Prefers scenarios of the current difficulty that were seen longest ago. */
export function socialTask(seed: string, level: number, seen: string[] = []): ThinkingTask {
  const rng = createRng(seed);
  const difficulty = level <= 3 ? 1 : level <= 6 ? 2 : 3;
  const pool = SCENARIOS.filter(item => item.level <= difficulty);
  const lastSeen = (id: string) => { const index = seen.lastIndexOf(id); return index < 0 ? -1 : index; };
  const ranked = rng.shuffle(pool).sort((a, b) => lastSeen(a.id) - lastSeen(b.id) || b.level - a.level);
  const scenario = ranked[0];
  const order = rng.shuffle(scenario.options.map((_, index) => index));
  const ids = "abcd";
  return { id: seed, family: "situationen", level, item: scenario.id, prompt: "Wie reagierst du am besten?",
    visual: { kind: "statements", items: [scenario.situation] },
    answer: { kind: "choice", options: order.map((index, position) => ({ id: ids[position], text: scenario.options[index][0] })), correct: ids[order.indexOf(scenario.best)] },
    tools: scenario.tools, hint: "Welche Antwort klärt die Sache und erhält zugleich die Beziehung?",
    steps: [`Am besten: ${scenario.options[scenario.best][1]}`, ...order.filter(index => index !== scenario.best).map(index => `„${scenario.options[index][0]}“ ${scenario.options[index][1]}`)],
    seconds: 60 + level * 4 };
}
