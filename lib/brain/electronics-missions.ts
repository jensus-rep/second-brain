import { buildCircuit, type Circuit, type Part, type PartKind, type PartRow, type WireRow } from "./circuit.ts";
import type { Size } from "./circuit-editing.ts";
import { Simulation } from "./circuit-simulation.ts";
import { amps, glow, lit, record, switches, truthMet, volts, within, type Goal, type Lab, type Truth } from "./electronics-goals.ts";

/**
 * The course: every mission starts with a circuit that lacks something and is done when the circuit
 * behaves as asked. How it is built is up to the learner, so goals look at voltages, currents and
 * light, never at the drawing. `**word**` marks a term.
 */
export type Mission = {
  id: string; chapter: string; title: string; story: string; task: string;
  /** What the box offers; without parts the mission is only about wires or values. */ box: PartKind[];
  /** Values that new parts start with. */ values: Partial<Record<PartKind, number>>;
  size: Size; start: Circuit; solution: Circuit; goals: Goal[]; truth?: Truth;
  /** The part whose voltage and current are drawn over time. */ scope?: string;
  hints: string[]; insight: string; formula?: string;
  question: { prompt: string; options: [string, string, string]; why: string };
};
export const CHAPTERS = [
  { id: "kreis", title: "Der Stromkreis", goal: "Vom ersten Licht bis zur Sicherung" },
  { id: "messen", title: "Messen und Rechnen", goal: "Spannung, Strom und Widerstand im Griff" },
  { id: "bauteile", title: "Bauteile mit Charakter", goal: "Diode, Kondensator, Spule und Motor" },
  { id: "logik", title: "Schalten und Logik", goal: "Und, Oder und das Treppenlicht" },
  { id: "transistor", title: "Der Transistor", goal: "Ein kleiner Strom steuert einen großen" },
  { id: "wechsel", title: "Wechselstrom", goal: "Vom Generator zum Netzteil" },
] as const;

type Recipe = Omit<Mission, "chapter" | "size" | "start" | "solution" | "box" | "values" | "goals"> & {
  size?: [number, number]; box?: PartKind[]; values?: Mission["values"];
  parts: PartRow[]; wires?: WireRow[];
  /** What the sample solution adds, changes and takes away. */
  add?: { parts?: PartRow[]; wires?: WireRow[]; set?: Record<string, Partial<Part>>; drop?: string[] };
  goals?: [text: string, test: Goal["test"], kind?: "live" | "once"][];
};
function mission(chapter: (typeof CHAPTERS)[number]["id"], { size = [16, 12], box = [], values = {}, parts, wires = [], add = {}, goals = [], truth, ...rest }: Recipe): Mission {
  const full = buildCircuit([...parts, ...add.parts ?? []], [...wires, ...add.wires ?? []]);
  return {
    ...rest, truth, chapter, box, values, size: { width: size[0], height: size[1] }, start: buildCircuit(parts, wires),
    solution: { parts: full.parts.map(part => ({ ...part, ...add.set?.[part.id] })), wires: full.wires.filter(wire => !add.drop?.includes(wire.id)) },
    // A table of switch positions is always the first goal of its mission.
    goals: [...truth ? [{ text: "Die Lampe folgt der Tabelle", test: ({ circuit }: Lab) => truthMet(circuit, truth) }] : [], ...goals.map(([text, test, kind]) => ({ text, test, ...(kind && { live: true }), ...(kind === "once" && { once: true }) }))],
  };
}

const light = (level: number) => (part: Part) => part.kind === "ldr" ? { level } : null;
/** The circuit goes on after the push button is let go. */
const released = (circuit: Circuit, pressed: Simulation) => new Simulation({ ...circuit, parts: circuit.parts.map(part => ({ ...part, ...switches(false)(part) })) }, pressed);
/** Speed of the motor for all four positions of two change-over switches. */
const directions = (trial: Lab["trial"]) => [0, 1, 2, 3].map(row => trial(part => part.id === "t2" ? { on: !!(row & 1) } : part.id === "t3" ? { on: !!(row & 2) } : null, 1.5).reading("t4")?.state.speed ?? 0);

/** Two transistors that switch each other off; the capacitors in the middle are missing. */
export const blinkerParts = (): PartRow[] => [
  ["batterie", 1, 7, 1], ["widerstand", 4, 3, 1, { value: 470 }], ["led", 4, 7, 1], ["widerstand", 7, 3, 1, { value: 10_000 }], ["widerstand", 11, 3, 1, { value: 10_000 }],
  ["widerstand", 14, 3, 1, { value: 470 }], ["led", 14, 7, 1, { color: "blau" }], ["npn", 4, 11, 4], ["npn", 14, 11],
];
export const blinkerWires = (): WireRow[] => [[1, 5, 1, 1], [1, 1, 14, 1], [1, 9, 1, 13], [1, 13, 14, 13], [4, 9, 7, 9], [11, 9, 12, 11], [11, 5, 12, 9], [7, 5, 7, 7], [7, 7, 6, 11], [11, 7, 13, 9], [13, 9, 14, 9]];
/** Leads around a bridge of four diodes with the source on the left and the load on the right. */
export const bridgeWires = (): WireRow[] => [[2, 5, 4, 5], [4, 5, 6, 7, "v"], [2, 9, 8, 13, "v"], [8, 13, 10, 7, "v"], [6, 3, 14, 3], [6, 11, 14, 11], [14, 3, 14, 5], [14, 9, 14, 11]];

const CIRCLE: Mission[] = [
  mission("kreis", {
    id: "licht-an", title: "Licht an",
    story: "Eine Batterie hat zwei Pole. Am Minuspol gibt es zu viele Elektronen, am Pluspol zu wenige. Dieser Unterschied heißt **Spannung**. Er treibt den **Strom** an, sobald ein geschlossener Weg die Pole verbindet.",
    task: "Verbinde Batterie und Lampe mit zwei Leitungen. Ziehe dazu von einem Anschluss zum anderen.",
    parts: [["batterie", 3, 6, 1], ["lampe", 13, 6, 1]],
    add: { wires: [[3, 4, 13, 4], [3, 8, 13, 8]] },
    goals: [["Die Lampe leuchtet", ({ live }) => lit(live, "t2", 0.5), "live"]],
    hints: ["Die Punkte an den Enden der Bauteile sind die Anschlüsse. Fang oben an der Batterie an und ziehe zur Lampe.", "Eine Leitung reicht nicht. Der Strom muss auch wieder zurück zur Batterie."],
    insight: "Ein **Stromkreis** ist ein Kreis: vom Pluspol durch die Lampe zurück zum Minuspol. In der Lampe geht der Strom nicht verloren, er gibt dort nur Energie ab. Die hellen Perlen zeigen die **technische Stromrichtung** von Plus nach Minus. So ist es festgelegt, und so zeichnet man jeden Schaltplan. Die **Elektronen** wandern andersherum, von Minus nach Plus. Der Knopf „Strom + → −“ schaltet um.",
    question: { prompt: "Was passiert, wenn du eine der beiden Leitungen entfernst?", options: ["Die Lampe geht sofort aus.", "Die Lampe leuchtet halb so hell.", "Die Lampe leuchtet weiter, bis der Strom verbraucht ist."], why: "Ist der Kreis an einer Stelle offen, fließt überall kein Strom mehr. Auch vor der Lücke nicht." },
  }),
  mission("kreis", {
    id: "schalter", title: "Ein und aus",
    story: "Ein **Schalter** ist eine Lücke im Stromkreis, die du öffnen und schließen kannst. Mehr steckt nicht dahinter.",
    task: "Setze den Schalter in die Lücke und schalte die Lampe ein und wieder aus.",
    box: ["schalter"],
    parts: [["batterie", 3, 6, 1], ["lampe", 13, 6, 1]], wires: [[3, 4, 6, 4], [10, 4, 13, 4], [3, 8, 13, 8]],
    add: { parts: [["schalter", 8, 4]] },
    goals: [
      ["Bei geschlossenem Schalter leuchtet die Lampe", ({ of, trial }) => of("schalter").length > 0 && lit(trial(switches(true)), "t2", 0.5)],
      ["Bei offenem Schalter ist sie aus", ({ of, trial }) => of("schalter").length > 0 && !lit(trial(switches(false)), "t2")],
      ["Du hast eingeschaltet", ({ of, live }) => of("schalter").some(part => part.on) && lit(live, "t2", 0.5), "once"],
    ],
    hints: ["Tippe unten auf den Schalter. Er springt von selbst in eine passende Lücke.", "Ein kurzer Tipp auf den Schalter legt ihn um."],
    insight: "Ein **offener** Schalter unterbricht den Kreis, ein **geschlossener** ist praktisch ein Stück Leitung. Es ist egal, ob er vor oder hinter der Lampe sitzt.",
    question: { prompt: "Der Schalter sitzt zwischen Lampe und Minuspol statt am Pluspol. Schaltet er die Lampe trotzdem aus?", options: ["Ja, die Stelle im Kreis spielt keine Rolle.", "Nein, der Strom hat die Lampe dann schon erreicht.", "Nur, wenn man auch die Batterie umdreht."], why: "Im Kreis fließt überall derselbe Strom. Eine Lücke an beliebiger Stelle stoppt ihn ganz." },
  }),
  mission("kreis", {
    id: "reihe", title: "Hintereinander",
    story: "Zwei Lampen, eine Batterie. Liegen beide im selben Weg, nennt man das **Reihenschaltung**.",
    task: "Baue eine zweite Lampe so ein, dass der Strom nacheinander durch beide fließt.",
    box: ["lampe"],
    parts: [["batterie", 3, 6, 1], ["lampe", 8, 3]], wires: [[3, 4, 6, 3, "v"], [3, 8, 13, 8]],
    add: { parts: [["lampe", 13, 6, 1]], wires: [[10, 3, 13, 4]] },
    goals: [
      ["Durch beide Lampen fließt derselbe Strom", ({ of, trial }) => { const lamps = of("lampe"), sim = trial(); return lamps.length === 2 && Math.abs(amps(sim, lamps[0].id)) > 0.02 && Math.abs(Math.abs(amps(sim, lamps[0].id)) - Math.abs(amps(sim, lamps[1].id))) < 1e-4; }],
      ["Sie teilen sich die Spannung der Batterie", ({ of, trial }) => { const lamps = of("lampe"), sim = trial(); return lamps.length === 2 && lamps.every(lamp => within(Math.abs(volts(sim, lamp.id)), 3, 6)); }],
    ],
    hints: ["Die zweite Lampe gehört zwischen das rechte Ende der ersten und die untere Leitung.", "Drehe die neue Lampe mit dem Knopf im Bauteilfeld, dann passt sie rechts genau hinein."],
    insight: "In der **Reihenschaltung** ist der Strom überall gleich. Die 9 V verteilen sich auf beide Lampen, jede bekommt 4,5 V. Zusammen haben sie den doppelten Widerstand, also fließt nur halb so viel Strom: beide leuchten schwach.",
    formula: "U = U₁ + U₂",
    question: { prompt: "Was geschieht, wenn eine der beiden Lampen durchbrennt?", options: ["Beide gehen aus.", "Die andere leuchtet heller.", "Die andere leuchtet unverändert weiter."], why: "Die kaputte Lampe ist eine Lücke im einzigen Weg. So fielen früher ganze Lichterketten aus." },
  }),
  mission("kreis", {
    id: "parallel", title: "Nebeneinander",
    story: "Zu Hause werden die Lampen nicht dunkler, wenn du eine weitere einschaltest. Dort hat jede ihren eigenen Weg: eine **Parallelschaltung**.",
    task: "Baue die zweite Lampe so ein, dass beide mit voller Helligkeit leuchten.",
    box: ["lampe"],
    parts: [["batterie", 3, 6, 1], ["lampe", 8, 6, 1]], wires: [[3, 4, 8, 4], [3, 8, 8, 8]],
    add: { parts: [["lampe", 13, 6, 1]], wires: [[8, 4, 13, 4], [8, 8, 13, 8]] },
    goals: [
      ["Beide Lampen leuchten voll", ({ of, trial }) => { const lamps = of("lampe"), sim = trial(); return lamps.length === 2 && lamps.every(lamp => lit(sim, lamp.id, 0.9)); }],
      ["Jede leuchtet auch ohne die andere", ({ of, circuit, trial }) => { const lamps = of("lampe"); return lamps.length === 2 && lamps.every(lamp => lit(trial(part => part.id !== lamp.id && part.kind === "lampe" ? { value: 1e6 } : null), lamp.id, 0.9)) && circuit.parts.length > 2; }],
    ],
    hints: ["Beide Lampen sollen oben direkt am Pluspol und unten direkt am Minuspol hängen.", "Verbinde oben mit oben und unten mit unten."],
    insight: "In der **Parallelschaltung** liegt an jeder Lampe die volle Spannung. Dafür addieren sich die Ströme: Achte auf die Leitung an der Batterie, dort laufen die Perlen schneller als in den Zweigen.",
    formula: "I = I₁ + I₂",
    question: { prompt: "Eine Lampe zieht 100 mA. Wie viel liefert die Batterie bei drei gleichen Lampen nebeneinander?", options: ["300 mA", "100 mA", "33 mA"], why: "Jeder Zweig zieht seinen eigenen Strom. An der Batterie kommt alles zusammen: 3 · 100 mA." },
  }),
  mission("kreis", {
    id: "kurzschluss", title: "Kurzschluss!",
    story: "Jemand hat eine Leitung zu viel gelegt. Der Strom nimmt den bequemen Weg an der Lampe vorbei und wird riesig: ein **Kurzschluss**. Zum Glück hat die **Sicherung** den Kreis getrennt.",
    task: "Finde die falsche Leitung, lösche sie und ersetze danach die Sicherung.",
    parts: [["batterie", 3, 6, 1], ["sicherung", 7, 3, 0, { value: 0.25 }], ["lampe", 13, 6, 1]], wires: [[3, 4, 5, 3, "v"], [9, 3, 13, 4], [3, 8, 13, 8], [10, 3, 10, 8]],
    add: { drop: ["k4"] },
    goals: [
      ["Kein Weg führt mehr an der Lampe vorbei", ({ of, trial }) => { const sim = trial(); return of("sicherung").length > 0 && of("sicherung").every(part => !sim.isBroken(part.id)) && !sim.shorted(); }],
      ["Die neue Sicherung hält und die Lampe leuchtet", ({ of, live }) => of("sicherung").some(part => !live.isBroken(part.id) && Math.abs(amps(live, part.id)) > 0.05) && lit(live, "t3", 0.5), "live"],
    ],
    hints: ["Verfolge den Weg hinter der Sicherung. Wo kommt man zum Minuspol, ohne durch die Lampe zu gehen?", "Tippe die senkrechte Leitung in der Mitte an und lösche sie. Tippe dann auf die Sicherung und auf „Ersetzen“."],
    insight: "Eine Leitung hat fast keinen **Widerstand**. Verbindet sie Plus direkt mit Minus, bremst nichts den Strom. Die Sicherung ist die gewollte Schwachstelle: Ihr dünner Draht schmilzt, bevor die Leitungen heiß werden.",
    question: { prompt: "Warum tauscht man eine Sicherung erst nach der Fehlersuche aus?", options: ["Die neue würde sofort wieder durchbrennen.", "Die neue muss sich erst an die Spannung gewöhnen.", "Der Strom ist sonst noch in der Leitung gespeichert."], why: "Die Sicherung ist nicht der Fehler, sie meldet ihn nur. Solange der Kurzschluss besteht, trennt auch die nächste." },
  }),
];

const MEASURE: Mission[] = [
  mission("messen", {
    id: "strom-messen", title: "Strom messen",
    story: "Strom misst man wie Wasser in einem Rohr: Das Messgerät muss **im Weg** sitzen, damit alles hindurchfließt. Die Einheit heißt **Ampere**, in der Elektronik meist **Milliampere** (mA).",
    task: "Setze den Strommesser in den Kreis und lies ab, wie viel Strom die Lampe zieht.",
    box: ["amperemeter"],
    parts: [["batterie", 3, 6, 1], ["lampe", 13, 6, 1]], wires: [[3, 4, 6, 4], [10, 4, 13, 4], [3, 8, 13, 8]],
    add: { parts: [["amperemeter", 8, 4]] },
    goals: [
      ["Der Lampenstrom fließt durch das Messgerät", ({ of, trial }) => { const sim = trial(); return of("amperemeter").some(part => Math.abs(Math.abs(amps(sim, part.id)) - Math.abs(amps(sim, "t2"))) < 1e-3 && Math.abs(amps(sim, part.id)) > 0.02); }],
      ["Die Anzeige ist positiv", ({ of, trial }) => { const sim = trial(); return of("amperemeter").some(part => amps(sim, part.id) > 0.02); }],
    ],
    hints: ["Der Strommesser passt genau in die Lücke oben.", "Zeigt er ein Minus, ist er verkehrt herum eingebaut. Drehe ihn zweimal."],
    insight: "Ein Strommesser sitzt **in Reihe** und hat fast keinen Widerstand, damit er den Kreis nicht stört. Legst du ihn dagegen parallel zu etwas, wirkt er wie ein Kurzschluss.",
    question: { prompt: "Du misst vor der Lampe 100 mA. Wie viel misst du dahinter?", options: ["100 mA", "Etwas weniger, die Lampe hat Strom verbraucht.", "0 mA"], why: "Strom wird nicht verbraucht. Alles, was hineinfließt, kommt auch wieder heraus." },
  }),
  mission("messen", {
    id: "spannung-messen", title: "Spannung messen",
    story: "Spannung ist ein Unterschied zwischen **zwei Punkten**. Deshalb greift man sie links und rechts von einem Bauteil ab, ohne den Kreis zu öffnen. Die Einheit heißt **Volt**.",
    task: "Miss mit dem Spannungsmesser, wie viel Volt an einer der beiden Lampen liegen.",
    box: ["voltmeter"],
    parts: [["batterie", 3, 7, 1], ["lampe", 8, 3], ["lampe", 13, 7, 1]], wires: [[3, 5, 6, 3, "v"], [10, 3, 13, 5], [3, 9, 13, 9]],
    add: { parts: [["voltmeter", 8, 6]], wires: [[6, 3, 6, 6], [10, 3, 10, 6]] },
    goals: [
      ["Die Anzeige zeigt die Spannung einer Lampe", ({ of, trial }) => { const sim = trial(); return of("voltmeter").some(part => within(Math.abs(volts(sim, part.id)), 4.2, 4.8)); }],
      ["Beide Lampen leuchten wie vorher", ({ trial }) => { const sim = trial(); return lit(sim, "t2", 0.2) && lit(sim, "t3", 0.2); }],
    ],
    hints: ["Der Spannungsmesser gehört neben die Lampe, nicht in den Kreis.", "Verbinde seine beiden Anschlüsse mit den beiden Enden derselben Lampe."],
    insight: "Ein Spannungsmesser liegt **parallel** und hat einen riesigen Widerstand, damit kaum Strom durch ihn abzweigt. Die Farbe der Leitungen zeigt dasselbe: Orange ist hohe Spannung, Schwarz ist 0 V. In jeder Lampe fällt ein Teil davon ab.",
    question: { prompt: "Was passiert, wenn du den Spannungsmesser in Reihe in den Kreis setzt?", options: ["Die Lampen gehen aus.", "Die Lampen leuchten heller.", "Er brennt durch."], why: "Sein riesiger Widerstand lässt fast keinen Strom durch. Er zeigt dann nahezu die volle Batteriespannung an." },
  }),
  mission("messen", {
    id: "ohm", title: "Das ohmsche Gesetz",
    story: "Der **Widerstand** bremst den Strom. Wie stark, sagt eine einzige Formel, mit der du fast alles in der Elektronik ausrechnest.",
    task: "Tippe auf den Widerstand und wähle den Wert, bei dem 20 mA fließen (18 bis 22 mA sind genau genug).",
    parts: [["batterie", 3, 6, 1], ["widerstand", 8, 3, 0, { value: 100 }], ["amperemeter", 13, 6, 1]], wires: [[3, 4, 6, 3, "v"], [10, 3, 13, 4], [3, 8, 13, 8]],
    add: { set: { t2: { value: 470 } } },
    goals: [["Es fließen etwa 20 mA", ({ trial }) => within(Math.abs(amps(trial(), "t3")), 0.018, 0.022)]],
    hints: ["Rechne: R = U / I. Die Spannung ist 9 V, der Strom soll 0,02 A sein.", "9 V / 0,02 A = 450 Ω. Welcher Wert aus der Liste liegt am nächsten?"],
    insight: "Das **ohmsche Gesetz**: Doppelte Spannung heißt doppelter Strom, doppelter Widerstand heißt halber Strom. Widerstände gibt es nur in abgestuften Werten, deshalb nimmt man den nächstliegenden: 470 Ω.",
    formula: "U = R · I     I = U / R     R = U / I",
    question: { prompt: "An 900 Ω liegen 9 V. Wie viel Strom fließt?", options: ["10 mA", "100 mA", "8,1 A"], why: "I = U / R = 9 V / 900 Ω = 0,01 A = 10 mA." },
  }),
  mission("messen", {
    id: "led-retten", title: "Rette die LED",
    story: "Eine **LED** ist kein Lämpchen. Ab etwa 2 V lässt sie den Strom fast ungebremst durch und brennt durch. Sie braucht einen **Vorwiderstand**, der den Rest der Spannung übernimmt.",
    task: "Setze einen Widerstand in die Lücke, mit dem die LED hell leuchtet und heil bleibt: 10 bis 20 mA.",
    box: ["widerstand"], values: { widerstand: 47 },
    parts: [["batterie", 3, 6, 1], ["led", 13, 6, 1]], wires: [[3, 4, 6, 4], [10, 4, 13, 4], [3, 8, 13, 8]],
    add: { parts: [["widerstand", 8, 4, 0, { value: 470 }]] },
    goals: [
      ["Durch die LED fließen 10 bis 20 mA", ({ trial }) => within(amps(trial(), "t2"), 0.01, 0.0201)],
      ["Die LED auf dem Tisch ist heil und leuchtet", ({ live }) => lit(live, "t2", 0.4), "live"],
    ],
    hints: ["An der LED bleiben 2 V, am Widerstand also 9 V − 2 V = 7 V.", "7 V / 0,015 A sind rund 470 Ω. Ist die LED schon durchgebrannt, tippe sie an und wähle „Ersetzen“."],
    insight: "Der Vorwiderstand rechnet sich aus dem, was **übrig bleibt**: Batteriespannung minus LED-Spannung, geteilt durch den gewünschten Strom. Diese Rechnung steckt hinter jeder Kontrollleuchte.",
    formula: "R = (U − U_LED) / I",
    question: { prompt: "Blaue LED mit 3 V an einer 9-V-Batterie, gewünscht sind 20 mA. Welcher Vorwiderstand?", options: ["300 Ω", "450 Ω", "150 Ω"], why: "Am Widerstand liegen 9 V − 3 V = 6 V. 6 V / 0,02 A = 300 Ω." },
  }),
  mission("messen", {
    id: "spannungsteiler", title: "Spannung nach Maß",
    story: "Viele Bauteile brauchen weniger Spannung, als die Batterie liefert. Zwei Widerstände in Reihe teilen sie auf: ein **Spannungsteiler**.",
    task: "Ändere die beiden Widerstände, bis der Spannungsmesser etwa 3 V zeigt (2,8 bis 3,2 V). Sparsam bleiben: höchstens 10 mA.",
    size: [16, 12],
    parts: [["batterie", 3, 6, 1], ["widerstand", 8, 4, 1, { value: 1000 }], ["widerstand", 8, 8, 1, { value: 1000 }], ["voltmeter", 13, 8, 1]],
    wires: [[3, 4, 8, 2, "v"], [3, 8, 8, 10, "v"], [8, 6, 13, 6], [8, 10, 13, 10]],
    add: { set: { t3: { value: 470 } } },
    goals: [
      ["Der Spannungsmesser zeigt etwa 3 V", ({ trial }) => within(volts(trial(), "t4"), 2.8, 3.2)],
      ["Die Batterie liefert höchstens 10 mA", ({ trial }) => within(Math.abs(amps(trial(), "t1")), 1e-6, 0.01)],
    ],
    hints: ["3 V sind ein Drittel von 9 V. Der untere Widerstand muss also ein Drittel vom Ganzen sein.", "Der obere ist dann doppelt so groß wie der untere, zum Beispiel 1 kΩ oben und 470 Ω unten."],
    insight: "Die Spannung teilt sich im **Verhältnis der Widerstände** auf. Es kommt nicht auf die Werte an, sondern auf ihr Verhältnis. Große Werte sparen dabei Strom.",
    formula: "U₂ = U · R₂ / (R₁ + R₂)",
    question: { prompt: "Oben 3 kΩ, unten 1 kΩ, dazu 12 V. Welche Spannung liegt am unteren Widerstand?", options: ["3 V", "4 V", "9 V"], why: "1 kΩ von insgesamt 4 kΩ ist ein Viertel. Ein Viertel von 12 V sind 3 V." },
  }),
  mission("messen", {
    id: "dimmer", title: "Der Dimmer",
    story: "Ein **Drehregler** ist ein Widerstand mit einem beweglichen Abgriff, dem **Schleifer**. Drehst du, wird der Weg durch das Material länger oder kürzer.",
    task: "Baue den Drehregler so ein, dass du die Lampe stufenlos dimmen kannst.",
    box: ["poti"], values: { poti: 100 },
    parts: [["batterie", 3, 7, 1], ["lampe", 13, 7, 1]], wires: [[3, 5, 6, 5], [3, 9, 13, 9]],
    add: { parts: [["poti", 8, 5]], wires: [[8, 3, 13, 5]] },
    goals: [
      ["An einem Ende leuchtet die Lampe fast voll", ({ of, trial }) => of("poti").length > 0 && [0, 1].some(level => lit(trial(part => part.kind === "poti" ? { level } : null), "t2", 0.85))],
      ["Am anderen Ende leuchtet sie schwach", ({ of, trial }) => of("poti").length > 0 && [0, 1].some(level => { const sim = trial(part => part.kind === "poti" ? { level } : null); return !sim.shorted() && glow(sim, "t2") < 0.45; })],
      ["Du hast am Knopf gedreht", ({ of, live }) => of("poti").some(part => part.level !== undefined && Math.abs(part.level - 0.5) > 0.2) && lit(live, "t2", 0.05), "once"],
    ],
    hints: ["Du brauchst ein Ende und den Schleifer. Das ist der Anschluss in der Mitte.", "Linkes Ende an die Batterie, Schleifer an die Lampe. Den Knopf drehst du im Feld des Bauteils."],
    insight: "Mit einem Ende und dem Schleifer ist der Regler ein **veränderlicher Widerstand**. Mit allen drei Anschlüssen wird er zum einstellbaren Spannungsteiler, so wie im Lautstärkeregler.",
    question: { prompt: "Warum werden Dimmer mit reinem Widerstand heute kaum noch für helle Lampen benutzt?", options: ["Der Regler wandelt den Rest der Leistung in Wärme um.", "Der Strom fließt darin zu langsam.", "Sie funktionieren nur mit Batterien."], why: "Was die Lampe nicht bekommt, heizt den Regler. Moderne Dimmer schalten stattdessen sehr schnell ein und aus." },
  }),
];

const PARTS: Mission[] = [
  mission("bauteile", {
    id: "einbahnstrasse", title: "Einbahnstraße",
    story: "Eine **Diode** lässt Strom nur in eine Richtung durch. Eine LED ist auch eine Diode, und hier bleibt sie dunkel, obwohl alles verbunden ist.",
    task: "Finde heraus, was nicht stimmt, und bringe die LED zum Leuchten.",
    parts: [["batterie", 3, 6, 1], ["widerstand", 8, 3, 0, { value: 470 }], ["led", 13, 6, 3]], wires: [[3, 4, 6, 3, "v"], [10, 3, 13, 4], [3, 8, 13, 8]],
    add: { set: { t3: { turn: 1 } } },
    goals: [["Die LED leuchtet", ({ live }) => lit(live, "t3", 0.3), "live"]],
    hints: ["Schalte oben auf „Schaltplan“: Das Dreieck der LED zeigt, wohin Strom fließen darf.", "Tippe die LED an und drehe sie zweimal. Auch die Batterie umzudrehen hilft."],
    insight: "Die lange Seite der LED heißt **Anode** und gehört zum Pluspol, die abgeflachte **Kathode** zum Minuspol. In Sperrrichtung fließt praktisch nichts. In Durchlassrichtung kostet eine normale Diode etwa 0,7 V.",
    question: { prompt: "Wofür setzt man eine Diode direkt hinter den Batterieanschluss?", options: ["Sie schützt, wenn jemand die Batterie falsch einlegt.", "Sie verdoppelt die Spannung.", "Sie lädt die Batterie wieder auf."], why: "Falsch gepolt sperrt die Diode, und die Schaltung bekommt gar keinen Strom. Das kostet nur etwa 0,7 V." },
  }),
  mission("bauteile", {
    id: "nachleuchten", title: "Licht, das nachklingt",
    story: "Ein **Kondensator** speichert Ladung zwischen zwei Platten, wie ein kleiner Wassertank. Wird es knapp, gibt er sie wieder ab.",
    task: "Die LED soll noch mindestens eine Sekunde leuchten, nachdem du den Taster losgelassen hast.",
    box: ["kondensator"], values: { kondensator: 1e-4 },
    parts: [["batterie", 2, 7, 1], ["taster", 6, 3], ["widerstand", 11, 3, 0, { value: 470 }], ["led", 14, 6, 1]], wires: [[2, 5, 4, 3, "v"], [8, 3, 9, 3], [13, 3, 14, 4], [2, 9, 14, 10, "v"], [14, 8, 14, 10]],
    add: { parts: [["kondensator", 8, 7, 1, { value: 1e-3 }]], wires: [[8, 3, 8, 5], [8, 9, 8, 10]] },
    goals: [
      ["Eine Sekunde nach dem Loslassen leuchtet die LED noch", ({ circuit, trial }) => {
        const pressed = trial(switches(true), 2.5);
        if (!lit(pressed, "t4", 0.3)) return false;
        return lit(released(circuit, pressed).run(1), "t4", 0.05);
      }],
      ["Irgendwann geht sie von allein aus", ({ circuit, trial }) => !lit(released(circuit, trial(switches(true), 2.5)).run(12), "t4", 0.05)],
      ["Du hast den Taster gedrückt", ({ of, live }) => of("taster").some(part => part.on) && lit(live, "t4", 0.2), "once"],
    ],
    hints: ["Der Kondensator soll sich beim Drücken füllen und danach die LED versorgen. Er gehört also hinter den Taster.", "Verbinde ihn oben mit der Leitung zwischen Taster und Widerstand und unten mit der Rückleitung. Reicht es nicht, wähle eine größere Kapazität."],
    insight: "Solange du drückst, lädt sich der Kondensator auf. Danach ist er für kurze Zeit selbst die Batterie. Seine Größe heißt **Kapazität** und wird in **Farad** gemessen. Genauso überbrücken Netzteile kurze Lücken.",
    question: { prompt: "Der Widerstand vor der LED wird verdoppelt. Wie verändert sich das Nachleuchten?", options: ["Es dauert etwa doppelt so lang, ist aber schwächer.", "Es dauert halb so lang.", "Es bleibt gleich."], why: "Durch den größeren Widerstand fließt weniger Strom heraus. Der gleiche Vorrat reicht länger." },
  }),
  mission("bauteile", {
    id: "zeitkonstante", title: "Eine Sekunde einstellen",
    story: "Wie schnell sich ein Kondensator füllt, bestimmen zwei Werte: Widerstand mal Kapazität ergibt die **Zeitkonstante** τ (Tau). Nach dieser Zeit ist er zu 63 % voll.",
    task: "Wähle Widerstand und Kondensator so, dass er nach einer Sekunde zu knapp zwei Dritteln geladen ist. Der Umschalter lädt und entlädt.",
    size: [16, 13], scope: "t4",
    parts: [["batterie", 1, 7, 1], ["umschalter", 5, 4, 4], ["widerstand", 9, 4, 0, { value: 1000 }], ["kondensator", 13, 7, 1, { value: 1e-4 }]],
    wires: [[1, 5, 3, 3, "v"], [3, 5, 3, 11], [1, 9, 1, 11], [1, 11, 13, 11], [11, 4, 13, 5], [13, 9, 13, 11]],
    add: { set: { t4: { value: 1e-3 } } },
    goals: [
      ["Nach 1 Sekunde sind 55 bis 70 % erreicht", ({ trial }) => within(volts(trial(part => part.kind === "umschalter" ? { on: false } : null, 1), "t4") / 9, 0.55, 0.7)],
      ["Du hast ihn einmal entladen", ({ of }) => of("umschalter").some(part => part.on), "once"],
    ],
    hints: ["τ = R · C. Mit 1 kΩ und 100 µF sind das nur 0,1 Sekunden.", "1 kΩ mal 1 mF ergibt genau 1 Sekunde. 10 kΩ mal 100 µF ebenso. Tippe danach auf den Umschalter."],
    insight: "Die Kurve ist am Anfang steil und wird immer flacher: Je voller der Kondensator, desto weniger drückt nach. Nach etwa **fünf Zeitkonstanten** gilt er als voll. So entstehen Zeitgeber, Blinker und Filter.",
    formula: "τ = R · C",
    question: { prompt: "Welche Kombination hat ebenfalls eine Zeitkonstante von 1 Sekunde?", options: ["100 kΩ und 10 µF", "100 Ω und 100 µF", "1 kΩ und 1 µF"], why: "100.000 Ω · 0,00001 F = 1 s." },
  }),
  mission("bauteile", {
    id: "sanfter-start", title: "Sanfter Start",
    story: "Eine **Spule** ist aufgewickelter Draht mit einem Magnetfeld. Dieses Feld muss erst wachsen, deshalb wehrt sich die Spule gegen jede **Änderung** des Stroms.",
    task: "Setze die Spule so ein, dass die rechte Lampe sanft angeht, während die linke sofort hell ist.",
    box: ["spule"],
    parts: [["batterie", 2, 6, 1], ["schalter", 6, 2], ["lampe", 9, 7, 1], ["lampe", 14, 8, 1]], wires: [[2, 4, 4, 2, "v"], [8, 2, 14, 2], [9, 2, 9, 5], [2, 8, 14, 11, "v"], [9, 9, 9, 11], [14, 10, 14, 11]],
    add: { parts: [["spule", 14, 4, 1]] },
    goals: [
      ["Links ist es sofort hell, rechts noch dunkel", ({ trial }) => { const sim = trial(switches(true), 0.18); return lit(sim, "t3", 0.8) && glow(sim, "t4") < 0.5; }],
      ["Nach zwei Sekunden leuchten beide", ({ trial }) => { const sim = trial(switches(true), 2.5); return lit(sim, "t3", 0.8) && lit(sim, "t4", 0.7); }],
      ["Du hast eingeschaltet", ({ of, live }) => of("schalter").some(part => part.on) && lit(live, "t4", 0.5), "once"],
    ],
    hints: ["Die Lücke über der rechten Lampe wartet auf die Spule.", "Schalte aus und wieder ein, um den Unterschied zu sehen."],
    insight: "Der Kondensator bremst Änderungen der Spannung, die Spule bremst Änderungen des **Stroms**. Beim Ausschalten treibt sie ihn weiter. Ohne Ausweg entstünden dabei Hunderte Volt, deshalb schaltet man zu Spulen und Motoren oft eine Diode parallel. Echte Spulen dieser Größe wären riesig, hier siehst du den Effekt in Zeitlupe.",
    question: { prompt: "Was macht eine Spule, wenn schon lange derselbe Gleichstrom fließt?", options: ["Sie wirkt fast wie ein Stück Draht.", "Sie sperrt den Strom ganz.", "Sie lädt sich immer weiter auf."], why: "Nur Änderungen bremst sie. Bleibt der Strom gleich, ist sie einfach nur Draht." },
  }),
  mission("bauteile", {
    id: "rueckwaertsgang", title: "Der Rückwärtsgang",
    story: "Ein **Motor** dreht andersherum, sobald der Strom andersherum fließt. Mit zwei Umschaltern kannst du die Richtung wählen.",
    task: "Verbinde die vier freien Kontakte so mit Plus und Minus, dass der Motor vorwärts, rückwärts und gar nicht laufen kann.",
    size: [16, 14],
    parts: [["batterie", 2, 7, 1], ["umschalter", 7, 4, 4], ["umschalter", 7, 10, 4], ["motor", 12, 7, 1]], wires: [[2, 5, 4, 3, "v"], [2, 9, 2, 12], [9, 4, 12, 5], [9, 10, 12, 9]],
    add: { wires: [[4, 3, 5, 3], [4, 3, 4, 9], [4, 9, 5, 9], [2, 12, 5, 11], [5, 5, 3, 12]] },
    goals: [
      ["Der Motor kann in beide Richtungen drehen", ({ trial }) => { const speeds = directions(trial); return speeds.some(v => v > 0.5) && speeds.some(v => v < -0.5); }],
      ["Bei gleicher Stellung steht er still", ({ trial }) => { const speeds = directions(trial); return speeds.some(v => v > 0.5) && speeds.filter(v => Math.abs(v) < 0.05).length === 2; }],
      ["Du hast ihn einmal laufen lassen", ({ live }) => Math.abs(live.reading("t4")?.state.speed ?? 0) > 0.5, "once"],
    ],
    hints: ["Jeder Umschalter soll seine Seite des Motors entweder an Plus oder an Minus legen.", "Verbinde bei beiden Umschaltern den oberen Kontakt mit Plus und den unteren mit Minus. Leitungen dürfen sich kreuzen, ohne sich zu berühren."],
    insight: "Diese Anordnung heißt **H-Brücke**. Liegt links Plus und rechts Minus, dreht der Motor vorwärts, umgekehrt rückwärts. In Robotern und Fensterhebern sitzen an den Stellen der Schalter Transistoren.",
    question: { prompt: "Beim Anlaufen zieht der Motor viel mehr Strom als im Lauf. Warum?", options: ["Erst die Drehung erzeugt eine Gegenspannung.", "Der Draht ist am Anfang noch kalt und dünn.", "Die Batterie ist am Anfang voller."], why: "Ein drehender Motor ist zugleich ein Generator. Seine Gegenspannung bremst den Strom, im Stand fehlt sie." },
  }),
  mission("bauteile", {
    id: "fehlersuche", title: "Fehlersuche",
    story: "Diese Schaltung wurde in Eile gebaut. Der Schalter ist an, trotzdem bleibt es dunkel. Willkommen im Alltag der Elektronik.",
    task: "Zwei Fehler verstecken sich hier. Finde beide, bis die LED mit 5 bis 20 mA leuchtet.",
    box: ["voltmeter"],
    parts: [["batterie", 2, 6, 1], ["schalter", 6, 2, 0, { on: true }], ["widerstand", 11, 2, 0, { value: 1e6 }], ["led", 14, 6, 3, { color: "gruen" }]], wires: [[2, 4, 4, 2, "v"], [8, 2, 9, 2], [13, 2, 14, 4], [2, 8, 14, 8]],
    add: { set: { t3: { value: 470 }, t4: { turn: 1 } } },
    goals: [["Durch die LED fließen 5 bis 20 mA", ({ live, trial }) => within(amps(trial(switches(true)), "t4"), 0.005, 0.0201) && lit(live, "t4", 0.2), "live"]],
    hints: ["Prüfe jedes Bauteil einzeln: Ist die Richtung richtig? Passt der Wert?", "Die LED ist verpolt, und 1 MΩ lässt nur wenige Mikroampere durch. Mit 470 Ω klappt es."],
    insight: "Fehler findet man mit **Vermuten und Prüfen**: einen Punkt nach dem anderen, immer nur eine Sache ändern. Der Spannungsmesser hilft: Fällt die ganze Spannung an einem Bauteil ab, sperrt es oder ist viel zu groß.",
    question: { prompt: "An einem geschlossenen, heilen Schalter misst du bei fließendem Strom fast 0 V. Was bedeutet das?", options: ["Er arbeitet richtig.", "Er ist kaputt.", "Die Batterie ist leer."], why: "Ein geschlossener Schalter hat kaum Widerstand, also fällt an ihm fast keine Spannung ab." },
  }),
];

const LOGIC: Mission[] = [
  mission("logik", {
    id: "und", title: "Nur zusammen",
    story: "Eine Presse darf nur laufen, wenn **beide Hände** an den Knöpfen sind. In der Logik heißt das **Und**: Erst wenn A und B gelten, gilt das Ergebnis.",
    task: "Verdrahte die Schalter so, dass die Lampe nur leuchtet, wenn beide geschlossen sind.",
    parts: [["batterie", 3, 7, 1], ["lampe", 13, 7, 1], ["schalter", 5, 3], ["schalter", 11, 3]], wires: [[3, 9, 13, 9]],
    add: { wires: [[3, 5, 3, 3], [7, 3, 9, 3], [13, 3, 13, 5]] },
    truth: { switches: ["t3", "t4"], lamp: "t2", want: [[false, false, false, true]] },
    hints: ["Der Strom soll an beiden Schaltern vorbeimüssen.", "Batterie, erster Schalter, zweiter Schalter, Lampe: alles hintereinander."],
    insight: "Zwei Schalter **in Reihe** ergeben ein Und. Mit solchen Verknüpfungen rechnet jeder Computer, nur sind die Schalter dort winzig und werden elektrisch betätigt.",
    question: { prompt: "Drei Schalter in Reihe: Bei wie vielen der acht möglichen Stellungen leuchtet die Lampe?", options: ["1", "3", "7"], why: "Nur wenn alle drei geschlossen sind. Jede andere Stellung hat mindestens eine Lücke." },
  }),
  mission("logik", {
    id: "oder", title: "Einer genügt",
    story: "Das Licht im Auto geht an, sobald **irgendeine** Tür offen ist. Das ist ein **Oder**.",
    task: "Verdrahte die Schalter so, dass schon einer allein die Lampe einschaltet.",
    parts: [["batterie", 3, 7, 1], ["lampe", 13, 7, 1], ["schalter", 8, 2], ["schalter", 8, 5]], wires: [[3, 9, 13, 9]],
    add: { wires: [[3, 5, 6, 2, "v"], [10, 2, 13, 5], [6, 2, 6, 5], [10, 2, 10, 5]] },
    truth: { switches: ["t3", "t4"], lamp: "t2", want: [[false, true, true, true]] },
    hints: ["Es braucht zwei getrennte Wege zur Lampe.", "Verbinde die linken Enden beider Schalter mit dem Pluspol und die rechten beide mit der Lampe."],
    insight: "Zwei Schalter **parallel** ergeben ein Oder. Reihe heißt Und, parallel heißt Oder: Aus diesen beiden und der Umkehrung lässt sich jede Logik bauen.",
    question: { prompt: "Welche Schaltung passt zu: „Die Pumpe läuft, wenn der Hauptschalter an ist und einer von zwei Tastern gedrückt wird“?", options: ["Hauptschalter in Reihe mit zwei parallelen Tastern", "Alle drei in Reihe", "Alle drei parallel"], why: "Das Oder der Taster ist die Parallelschaltung, das Und mit dem Hauptschalter die Reihe davor." },
  }),
  mission("logik", {
    id: "treppenlicht", title: "Das Treppenlicht",
    story: "Unten einschalten, oben ausschalten, und umgekehrt. Das geht nicht mit zwei normalen Schaltern, aber mit zwei **Umschaltern**.",
    task: "Verbinde die beiden Umschalter so, dass jeder von ihnen das Licht jederzeit ändern kann.",
    parts: [["batterie", 3, 7, 1], ["lampe", 14, 7, 1], ["umschalter", 5, 3], ["umschalter", 12, 3, 4]], wires: [[3, 5, 3, 3], [14, 3, 14, 5], [3, 9, 14, 9]],
    add: { wires: [[7, 2, 10, 2], [7, 4, 10, 4]] },
    truth: { switches: ["t3", "t4"], lamp: "t2", want: [[true, false, false, true], [false, true, true, false]] },
    hints: ["Zwischen den Umschaltern verlaufen zwei Leitungen.", "Verbinde oben mit oben und unten mit unten."],
    insight: "Diese **Wechselschaltung** steckt in fast jedem Treppenhaus. Stehen beide auf derselben Leitung, ist der Kreis geschlossen. Jedes Umlegen ändert das. In der Logik heißt dieses Verhalten **Entweder-oder** (XOR).",
    question: { prompt: "Das Licht ist an. Beide Schalter werden gleichzeitig umgelegt. Was ist danach?", options: ["Das Licht ist wieder an.", "Das Licht ist aus.", "Es gibt einen Kurzschluss."], why: "Zwei Änderungen heben sich auf. Beide stehen nun gemeinsam auf der anderen Leitung." },
  }),
];

const TRANSISTOR: Mission[] = [
  mission("transistor", {
    id: "verstaerker", title: "Klein steuert groß",
    story: "Der **Transistor** ist ein Schalter ohne Hebel. Ein winziger Strom in die **Basis** öffnet den Weg für einen großen vom **Kollektor** zum **Emitter**. Er hat die Welt verändert.",
    task: "Setze einen Widerstand vor die Basis. Der Taster soll die Lampe schalten, dabei dürfen höchstens 5 mA in die Basis fließen.",
    box: ["widerstand"], values: { widerstand: 100 },
    parts: [["batterie", 2, 6, 1], ["lampe", 12, 4, 1], ["npn", 12, 8], ["taster", 4, 5, 1]], wires: [[2, 4, 12, 2, "v"], [4, 2, 4, 3], [2, 8, 12, 11, "v"], [12, 10, 12, 11], [4, 7, 5, 8, "v"], [9, 8, 10, 8]],
    add: { parts: [["widerstand", 7, 8, 0, { value: 4700 }]] },
    goals: [
      ["Gedrückt leuchtet die Lampe voll", ({ trial }) => lit(trial(switches(true)), "t2", 0.8)],
      ["Losgelassen ist sie aus", ({ trial }) => !lit(trial(switches(false)), "t2")],
      ["In die Basis fließen höchstens 5 mA", ({ trial }) => within(amps(trial(switches(true)), "t3"), 1e-5, 0.005)],
    ],
    hints: ["An der Basis bleiben etwa 0,7 V, am Widerstand also gut 8 V.", "8,3 V / 0,005 A = 1660 Ω. Jeder Wert darüber ist recht, solange die Lampe voll leuchtet, zum Beispiel 4,7 kΩ."],
    insight: "Durch die Lampe fließen 100 mA, durch die Basis keine 2 mA. Dieses Verhältnis heißt **Verstärkung**, hier ist es bis zu 200. So steuert der schwache Ausgang eines Mikrocontrollers einen Motor.",
    formula: "I_C = B · I_B",
    question: { prompt: "Warum braucht die Basis einen Widerstand?", options: ["Zwischen Basis und Emitter sitzt eine Diode, die den Strom kaum bremst.", "Damit die Lampe nicht zu hell wird.", "Damit der Transistor langsamer schaltet."], why: "Ab etwa 0,7 V leitet diese Strecke wie jede Diode. Ohne Widerstand wäre der Basisstrom viel zu groß." },
  }),
  mission("transistor", {
    id: "nachtlicht", title: "Das Nachtlicht",
    story: "Jetzt denkt die Schaltung mit. Ein **Lichtsensor** hat im Hellen wenig Widerstand und im Dunkeln viel. Zusammen mit einem festen Widerstand entsteht ein Spannungsteiler, der auf Licht reagiert.",
    task: "Setze den Lichtsensor so ein, dass die Lampe nur im Dunkeln leuchtet.",
    size: [16, 14], box: ["ldr"],
    parts: [["batterie", 2, 7, 1], ["widerstand", 6, 4, 1, { value: 10_000 }], ["npn", 12, 8], ["lampe", 12, 4, 1]], wires: [[2, 5, 6, 1, "v"], [6, 1, 6, 2], [6, 1, 12, 2], [2, 9, 6, 13, "v"], [6, 13, 12, 10], [6, 6, 6, 8], [6, 8, 10, 8], [6, 12, 6, 13]],
    add: { parts: [["ldr", 6, 10, 1]] },
    goals: [
      ["Im Dunkeln leuchtet die Lampe", ({ of, trial }) => of("ldr").length > 0 && lit(trial(light(0.05)), "t4", 0.6)],
      ["Im Hellen ist sie aus", ({ of, trial }) => of("ldr").length > 0 && !lit(trial(light(0.95)), "t4")],
      ["Du hast es hell und dunkel werden lassen", ({ of }) => of("ldr").some(part => part.level !== undefined && Math.abs(part.level - 0.5) > 0.3), "once"],
    ],
    hints: ["Im Hellen soll der Sensor der Basis den Strom wegnehmen. Wohin muss er ihn ableiten?", "Er gehört zwischen Basis und Minuspol, also in die Lücke unter dem Widerstand. Das Licht stellst du im Feld des Sensors ein."],
    insight: "Hell: Der Sensor leitet gut und zieht die Basis unter 0,7 V, der Transistor sperrt. Dunkel: Der Strom nimmt den Weg in die Basis, die Lampe geht an. **Sensor, Spannungsteiler, Transistor**: Nach diesem Muster arbeiten unzählige Geräte.",
    question: { prompt: "Was passiert, wenn du Lichtsensor und festen Widerstand vertauschst?", options: ["Die Lampe leuchtet nur noch im Hellen.", "Die Lampe leuchtet immer.", "Nichts ändert sich."], why: "Jetzt speist der Sensor die Basis. Im Hellen lässt er viel Strom durch, im Dunkeln kaum." },
  }),
  mission("transistor", {
    id: "nicht", title: "Das Gegenteil",
    story: "Und und Oder kennst du schon. Es fehlt die Umkehrung: **Nicht**. Eine Taste, die etwas ausschaltet, solange man sie drückt.",
    task: "Verdrahte die Schaltung so, dass die Lampe leuchtet und beim Drücken des Tasters ausgeht.",
    size: [16, 14],
    parts: [["batterie", 2, 7, 1], ["widerstand", 6, 4, 1, { value: 4700 }], ["npn", 12, 8], ["lampe", 12, 4, 1], ["taster", 6, 10, 1]], wires: [[2, 5, 6, 1, "v"], [6, 1, 6, 2], [6, 1, 12, 2], [2, 9, 6, 13, "v"]],
    add: { wires: [[6, 6, 6, 8], [6, 8, 10, 8], [6, 12, 6, 13], [6, 13, 12, 10]] },
    truth: { switches: ["t5"], lamp: "t4", want: [[true, false]] },
    goals: [
      ["Dabei entsteht kein Kurzschluss", ({ trial }) => !trial(switches(true)).shorted() && !trial(switches(false)).shorted()],
    ],
    hints: ["Es ist dieselbe Idee wie beim Nachtlicht: Etwas nimmt der Basis den Strom weg.", "Widerstand zur Basis, Taster zwischen Basis und Minuspol. Der Emitter gehört an Minus."],
    insight: "Das ist ein **Inverter**, ein Nicht-Gatter. Setzt du statt eines Tasters zwei in Reihe, entsteht **Nicht-Und** (NAND). Aus NAND allein lässt sich jeder Computer bauen.",
    question: { prompt: "Zwei Inverter hintereinander: Was kommt heraus?", options: ["Dasselbe wie am Eingang", "Immer an", "Immer aus"], why: "Das Gegenteil vom Gegenteil ist das Original. In der Praxis frischt man so schwache Signale auf." },
  }),
  mission("transistor", {
    id: "blinker", title: "Der Blinker",
    story: "Zwei Transistoren, die sich gegenseitig ausschalten: Sobald der eine leitet, sperrt er über einen Kondensator den anderen, aber nur für kurze Zeit. Dann kippt alles zurück.",
    task: "Es fehlen die beiden Kondensatoren in der Mitte. Setze sie ein und sieh zu, wie die Schaltung zu leben beginnt.",
    size: [16, 14], box: ["kondensator"], values: { kondensator: 1e-4 },
    parts: blinkerParts(), wires: blinkerWires(),
    add: { parts: [["kondensator", 9, 9, 0, { value: 1e-4 }], ["kondensator", 9, 7, 0, { value: 1e-4 }]] },
    goals: [
      ["Die beiden LEDs blinken abwechselnd", ({ of, trial }) => {
        if (of("kondensator").length < 2) return false;
        const sides = record(trial(undefined, 1.5), 9, sim => Math.sign(glow(sim, "t3") - glow(sim, "t7")), 0.05);
        return sides.filter((side, i) => i > 0 && side !== sides[i - 1]).length >= 3;
      }],
    ],
    hints: ["In der Mitte warten zwei waagerechte Lücken übereinander.", "Tippe zweimal auf den Kondensator, beide springen in die Lücken. Achte auf gleiche Werte."],
    insight: "Diese Kippschaltung heißt **astabiler Multivibrator**. Sie hat keinen ruhigen Zustand und schwingt von selbst. Das Tempo bestimmen die 10-kΩ-Widerstände und die Kondensatoren. Ein solcher **Takt** treibt jede digitale Schaltung an.",
    formula: "T ≈ 1,4 · R · C",
    question: { prompt: "Wie bringst du den Blinker auf das doppelte Tempo?", options: ["Beide Kondensatoren halbieren", "Beide Kondensatoren verdoppeln", "Eine zweite Batterie in Reihe schalten"], why: "Halbe Kapazität heißt halbe Ladezeit. Die Batteriespannung ändert das Tempo dagegen kaum." },
  }),
];

const ALTERNATING: Mission[] = [
  mission("wechsel", {
    id: "welle", title: "Hin und her",
    story: "Eine Batterie schiebt immer in dieselbe Richtung. Aus der Steckdose kommt **Wechselstrom**: Er ändert 100-mal pro Sekunde die Richtung. Unsere Quelle schwingt ganz langsam, damit du es sehen kannst.",
    task: "Eine LED blinkt schon mit. Setze eine zweite so ein, dass sie genau in den Pausen der ersten leuchtet.",
    box: ["led"], scope: "t1",
    parts: [["wechselquelle", 3, 7, 1], ["widerstand", 7, 3, 0, { value: 470 }], ["led", 10, 7, 1]], wires: [[3, 5, 5, 3, "v"], [9, 3, 14, 3], [10, 3, 10, 5], [3, 9, 14, 9]],
    add: { parts: [["led", 14, 7, 3, { color: "blau" }]], wires: [[14, 3, 14, 5]] },
    goals: [
      ["Beide LEDs leuchten, aber nie gleichzeitig", ({ of, trial }) => {
        const leds = of("led");
        if (leds.length !== 2) return false;
        const seen = record(trial(undefined, 0.5), 4.2, sim => leds.map(led => lit(sim, led.id, 0.3)));
        return leds.every((_, i) => seen.some(row => row[i])) && !seen.some(row => row[0] && row[1]);
      }],
    ],
    hints: ["Die zweite LED muss den Strom durchlassen, wenn er andersherum fließt.", "Baue sie parallel zur ersten ein, aber um 180 Grad gedreht."],
    insight: "Beim Wechselstrom tauschen Plus und Minus ständig die Rollen. Wie oft pro Sekunde eine ganze Welle durchläuft, heißt **Frequenz** und wird in **Hertz** gemessen. Im Haushalt sind es 50 Hz.",
    question: { prompt: "Die Steckdose hat 50 Hz. Wie lange dauert eine ganze Welle?", options: ["20 Millisekunden", "50 Millisekunden", "2 Sekunden"], why: "Eine Sekunde geteilt durch 50 sind 0,02 Sekunden, also 20 ms." },
  }),
  mission("wechsel", {
    id: "gleichrichter", title: "Nur die halbe Welle",
    story: "Elektronik braucht **Gleichstrom**. Eine Einbahnstraße kennst du schon, und genau die macht aus Hin und Her ein Nur-Hin.",
    task: "Sorge dafür, dass die Spannung am Widerstand nie negativ wird. Oben am Widerstand soll Plus sein.",
    box: ["diode"], scope: "t2",
    parts: [["wechselquelle", 3, 6, 1], ["widerstand", 13, 6, 1, { value: 1000 }]], wires: [[3, 4, 6, 4], [10, 4, 13, 4], [3, 8, 13, 8]],
    add: { parts: [["diode", 8, 4]] },
    goals: [
      ["Am Widerstand kommt Spannung an", ({ trial }) => Math.max(...record(trial(), 2.1, sim => volts(sim, "t2"))) > 7],
      ["Sie wird nie negativ", ({ of, trial }) => of("diode").length > 0 && Math.min(...record(trial(), 2.1, sim => volts(sim, "t2"))) > -0.05],
    ],
    hints: ["Die Diode passt in die Lücke. Die Kurve im Verlauf zeigt dir, ob sie richtig herum sitzt.", "Der Strich auf der Diode muss zum Widerstand zeigen."],
    insight: "Das ist ein **Einweggleichrichter**. Er schneidet die negative Hälfte einfach ab. Billig, aber die halbe Energie bleibt liegen, und zwischen den Buckeln ist nichts.",
    question: { prompt: "Die Quelle hat 9 V Scheitelspannung. Warum erreicht der Widerstand nur gut 8 V?", options: ["An der Diode fallen etwa 0,7 V ab.", "Der Widerstand verbraucht den Strom.", "Die Quelle wird beim Schwingen schwächer."], why: "Jede leitende Siliziumdiode behält rund 0,7 V für sich." },
  }),
  mission("wechsel", {
    id: "bruecke", title: "Beide Hälften nutzen",
    story: "Vier Dioden, geschickt angeordnet, klappen die negative Halbwelle nach oben. Egal, wie herum die Quelle gerade schiebt, am Ausgang kommt es immer richtig an.",
    task: "Zwei Dioden fehlen in der Brücke. Setze sie so ein, dass beide Halbwellen am Widerstand rechts ankommen.",
    size: [16, 14], box: ["diode"], scope: "t2",
    parts: [["wechselquelle", 2, 7, 1], ["widerstand", 14, 7, 1, { value: 1000 }], ["diode", 6, 5, 3], ["diode", 10, 9, 3]],
    wires: bridgeWires(),
    add: { parts: [["diode", 6, 9, 3], ["diode", 10, 5, 3]] },
    goals: [
      ["Die Spannung am Widerstand wird nie negativ", ({ of, trial }) => of("diode").length === 4 && Math.min(...record(trial(), 2.1, sim => volts(sim, "t2"))) > -0.05],
      ["Beide Halbwellen kommen an", ({ trial }) => { const values = record(trial(), 2, sim => volts(sim, "t2")); return values.reduce((sum, v) => sum + v, 0) / values.length > 3.8; }],
      ["Keine Diode schließt die Quelle kurz", ({ trial }) => !record(trial(), 2.1, sim => sim.shorted()).some(Boolean)],
    ],
    hints: ["Alle vier Dioden zeigen nach oben, zur Plusleitung.", "Setze die fehlenden in die beiden Lücken und drehe sie, bis der Strich oben ist."],
    insight: "Der **Brückengleichrichter** nutzt beide Halbwellen. Der Strom läuft immer durch zwei Dioden, deshalb gehen zweimal 0,7 V verloren. Diese Brücke sitzt am Eingang fast jedes Netzteils.",
    question: { prompt: "Wie viele der vier Dioden leiten in einem Augenblick?", options: ["Zwei", "Alle vier", "Eine"], why: "Eine führt zum Widerstand hin, eine zurück zur Quelle. In der nächsten Halbwelle übernimmt das andere Paar." },
  }),
  mission("wechsel", {
    id: "netzteil", title: "Dein erstes Netzteil",
    story: "Die Brücke liefert lauter Buckel, dazwischen fällt die Spannung auf null. Ein Mikrochip würde bei jeder Lücke abstürzen. Du kennst schon ein Bauteil, das Lücken überbrückt.",
    task: "Glätte die Spannung am Widerstand, bis sie nicht mehr unter 5,5 V sinkt.",
    size: [16, 14], box: ["kondensator"], values: { kondensator: 1e-4 }, scope: "t2",
    parts: [["wechselquelle", 2, 7, 1], ["widerstand", 14, 7, 1, { value: 2200 }], ["diode", 6, 5, 3], ["diode", 10, 9, 3], ["diode", 6, 9, 3], ["diode", 10, 5, 3]],
    wires: bridgeWires(),
    add: { parts: [["kondensator", 12, 7, 1, { value: 2.2e-3 }]], wires: [[12, 3, 12, 5], [12, 9, 12, 11]] },
    goals: [["Nach kurzem Anlauf bleibt die Spannung über 5,5 V", ({ trial }) => Math.min(...record(trial(undefined, 3), 2.1, sim => volts(sim, "t2"))) > 5.5]],
    hints: ["Der Kondensator gehört parallel zum Widerstand, zwischen obere und untere Leitung.", "100 µF sind zu wenig. Rechne τ = R · C: Sie sollte deutlich länger sein als die Lücke von einer Sekunde."],
    insight: "**Gleichrichten und Glätten**: Das ist der Kern eines Netzteils. Was noch übrig ist, heißt **Brummspannung**. Ein Spannungsregler bügelt sie in echten Geräten vollends glatt. Du hast den Weg von der Steckdose bis zur Elektronik einmal selbst gebaut.",
    question: { prompt: "Der angeschlossene Verbraucher zieht mehr Strom. Was macht die Brummspannung?", options: ["Sie wird größer.", "Sie wird kleiner.", "Sie bleibt gleich."], why: "Der Kondensator leert sich in den Lücken schneller. Man braucht dann mehr Kapazität." },
  }),
];

export const MISSIONS: Mission[] = [...CIRCLE, ...MEASURE, ...PARTS, ...LOGIC, ...TRANSISTOR, ...ALTERNATING];
export const missionById = (id: string | undefined) => MISSIONS.find(item => item.id === id);
