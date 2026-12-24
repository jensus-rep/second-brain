import { boxPath, outlined, type Mark } from "./diagram-marks.ts";

/** Signs for topic tiles on a 60 × 60 field: black outlines, exactly one part in the accent colour. */
const line = (d: string, width = 2): Mark => ({ kind: "path", d, line: "ink", width });
const accent = (d: string) => outlined(d, true);
const disc = (x: number, y: number, r: number) => boxPath(x - r, y - r, r * 2, r * 2, r);
const glyph = (text: string, x: number, y: number, size: number): Mark => ({ kind: "text", x, y, text, size, weight: 700, anchor: "middle" });
/** Speech bubble; the tail sits at the lower left or right. */
const bubble = (x: number, y: number, w: number, h: number, right = false) => {
  const r = 9, foot = right ? `H${x + w - 10}L${x + w - 10} ${y + h + 9}L${x + w - 22} ${y + h}` : `H${x + 22}L${x + 10} ${y + h + 9}L${x + 10} ${y + h}`;
  return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}${foot}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
};
const HEART = "M30 52C12 40 5 31 5 21C5 12 12 7 19 7C24 7 28 10 30 14C32 10 36 7 41 7C48 7 55 12 55 21C55 31 48 40 30 52Z";
const PIN = "M30 56C18 42 11 33 11 22A19 19 0 0 1 49 22C49 33 42 42 30 56Z";

const SIGNS: [topic: RegExp, marks: Mark[]][] = [
  // Zahlen und Zeit
  [/zahlen/i, [outlined(boxPath(3, 38, 14, 18, 3)), outlined(boxPath(23, 23, 14, 33, 3)), accent(boxPath(43, 5, 14, 51, 3))]],
  [/uhrzeit|zeitpunkt/i, [accent(disc(30, 30, 26)), line("M30 14V30L41 37", 4)]],
  [/tageszeit|heute/i, [accent("M8 38A22 22 0 0 1 52 38Z"), line("M3 38H57", 4), line("M14 49H46", 4)]],
  [/tage ordnen/i, [0, 1, 2].flatMap(row => [0, 1, 2].map(column => (row === 1 && column === 1 ? accent : outlined)(boxPath(3 + column * 19, 3 + row * 19, 15, 15, 4))))],
  [/gestern/i, [outlined(disc(33, 30, 23)), line("M33 16V30L42 35", 3), accent("M2 30L14 21V39Z")]],
  [/plan nennen/i, [outlined(boxPath(5, 10, 50, 45, 9)), line("M5 24H55"), line("M18 4V15"), line("M42 4V15"), accent(boxPath(33, 33, 13, 13, 4))]],
  // Laute
  [/hören/i, [accent("M6 23H16L30 11V49L16 37H6Z"), line("M38 22A11 11 0 0 1 38 38", 3), line("M45 14A21 21 0 0 1 45 46", 3)]],
  [/konsonant/i, [outlined(boxPath(3, 12, 32, 36, 8)), accent(boxPath(26, 12, 31, 36, 8)), glyph("k", 15, 37, 21), glyph("b", 41.5, 37, 21)]],
  [/^nasale$/i, [accent(disc(30, 30, 26)), glyph("ng", 30, 36, 22)]],
  [/nasalvokal/i, [accent(disc(30, 30, 26)), glyph("on", 30, 36, 22)]],
  [/vokale/i, [outlined(disc(20, 30, 17)), accent(disc(42, 30, 15)), glyph("a", 18, 36, 20), glyph("e", 42, 36, 20)]],
  [/u und ou/i, [outlined(disc(19, 30, 16)), accent(disc(41, 30, 17)), glyph("u", 17, 36, 19), glyph("ou", 41, 36, 19)]],
  [/stumme/i, [outlined(boxPath(3, 14, 54, 32, 9)), glyph("lit", 22, 36, 20), glyph("s", 43, 36, 20), { kind: "path", d: "M35 41L51 20", line: "accent", width: 4 }]],
  [/apostroph/i, [outlined(boxPath(3, 14, 54, 32, 9)), glyph("l", 14, 38, 24), accent("M22 19H31L26 31H21Z"), glyph("a", 42, 38, 24)]],
  // Gespräch
  [/wort erfragen/i, [outlined(bubble(3, 6, 54, 38)), line("M13 34H34", 3), accent(disc(43, 21, 9)), line("M13 24H27", 3)]],
  [/hilfe/i, [accent(disc(30, 30, 26)), outlined(disc(30, 30, 11)), line("M12 12L22 22"), line("M48 12L38 22"), line("M12 48L22 38"), line("M48 48L38 38")]],
  [/stand /i, [outlined(boxPath(3, 21, 54, 18, 9)), accent(boxPath(3, 21, 34, 18, 9)), line("M37 13V47", 3)]],
  [/absichern|satz prüfen/i, [accent(bubble(3, 6, 54, 38)), line("M19 25L27 33L42 17", 4)]],
  [/begrüßen/i, [outlined(bubble(3, 4, 36, 26)), accent(bubble(21, 22, 36, 26, true))]],
  [/vorstellen/i, [outlined(boxPath(3, 9, 54, 42, 9)), accent(disc(19, 25, 7)), accent("M9 43A10 10 0 0 1 29 43Z"), line("M36 24H49", 3), line("M36 35H46", 3)]],
  [/verabschieden|abschließen/i, [outlined("M8 5H38V55H8Z"), line("M29 29V33", 4), accent("M37 22H46V14L58 30L46 46V38H37Z")]],
  [/reaktion/i, [accent(bubble(3, 6, 54, 38)), line("M30 14V27", 5), line("M30 35V35.5", 5)]],
  [/nicht verstanden/i, [outlined(bubble(3, 6, 54, 38)), { kind: "path", d: "M13 25C17 15 21 15 25 25S33 35 37 25S45 15 48 25", line: "accent", width: 4 }]],
  [/umgangssprache/i, [accent(bubble(3, 6, 54, 38)), line("M16 25V25.5", 6), line("M30 25V25.5", 6), line("M44 25V25.5", 6)]],
  [/antwort öffnen/i, [outlined(bubble(3, 6, 40, 38)), line("M12 25H24", 3), accent("M31 19H44V11L58 25L44 39V31H31Z")]],
  [/zurückfragen|rückfrage|anschluss/i, [outlined(bubble(3, 4, 36, 26)), accent(bubble(21, 22, 36, 26, true)), glyph("?", 39, 42, 19)]],
  [/verneinen und fragen/i, [outlined(disc(20, 30, 17)), line("M8 42L32 18"), accent(disc(43, 30, 15)), glyph("?", 43, 37, 20)]],
  [/verneinen/i, [accent(disc(30, 30, 26)), line("M12 48L48 12", 4)]],
  [/fragen/i, [accent(bubble(3, 6, 54, 38)), glyph("?", 30, 34, 25)]],
  // Wörter und Sätze
  [/satzmuster/i, [outlined(boxPath(2, 18, 17, 24, 5)), accent(boxPath(21, 18, 18, 24, 5)), outlined(boxPath(41, 18, 17, 24, 5))]],
  [/beschreiben und besitzen/i, [outlined("M5 28L28 5H50A5 5 0 0 1 55 10V32L32 55A5 5 0 0 1 26 55L5 34A5 5 0 0 1 5 28Z"), accent(disc(42, 18, 6))]],
  [/umschreiben/i, [accent(disc(30, 30, 12)), { kind: "path", d: disc(30, 30, 26), line: "ink", dashed: true, width: 3 }]],
  [/schreibweise/i, [accent("M8 52L12 38L41 9A6 6 0 0 1 51 19L22 48Z"), line("M34 16L44 26"), line("M33 53H54", 3)]],
  [/bedeutung/i, [outlined(disc(17, 30, 14)), accent(boxPath(33, 16, 26, 28, 6)), line("M12 27H22", 3), line("M12 34H22", 3)]],
  [/wörter (?:festhalten|sichern)/i, [accent("M12 5H48V55L30 41L12 55Z"), line("M22 18H38", 3)]],
  [/verben/i, [outlined(boxPath(3, 14, 54, 32, 9)), accent(boxPath(33, 14, 24, 32, 9)), line("M12 30H25", 3), glyph("e", 45, 36, 20)]],
  [/artikel/i, [outlined(disc(18, 30, 15)), accent(disc(42, 30, 15)), glyph("le", 17, 36, 18), glyph("la", 43, 36, 18)]],
  [/adjektive/i, [outlined(boxPath(3, 6, 54, 21, 7)), accent(boxPath(3, 33, 54, 21, 7)), line("M13 16.500H30", 3), line("M13 43.500H30", 3), line("M46 11V22", 3), line("M46 38V49", 3)]],
  [/sätze verbinden|ablauf verbinden/i, [line("M17 30H43", 3), outlined(disc(14, 30, 11)), accent(disc(46, 30, 11))]],
  [/gründe und folgen/i, [outlined(boxPath(2, 18, 20, 24, 5)), line("M22 30H35", 3), line("M29 24L35 30L29 36", 3), accent(boxPath(38, 18, 20, 24, 5))]],
  [/reihenfolge/i, [outlined(disc(11, 47, 9)), outlined(disc(30, 30, 9)), accent(disc(49, 13, 9)), line("M17.500 41L23.500 36"), line("M36.500 24L42.500 19")]],
  // Alltag und Wünsche
  [/wünsche/i, [accent("M30 4L37.600 21.200L56 23L42.200 35.400L46.200 54L30 44.400L13.800 54L17.800 35.400L4 23L22.400 21.200Z")]],
  [/bestellen/i, [accent("M8 20H44V38A14 14 0 0 1 30 52H22A14 14 0 0 1 8 38Z"), line("M44 25H48A7 7 0 0 1 48 39H44"), line("M19 5V13", 3), line("M32 5V13", 3)]],
  [/vorlieben/i, [accent(HEART)]],
  [/befinden/i, [accent(disc(30, 30, 26)), line("M21 23V25", 5), line("M39 23V25", 5), line("M18 36A14 14 0 0 0 42 36", 3)]],
  [/absicht/i, [outlined(disc(30, 30, 26)), outlined(disc(30, 30, 16)), accent(disc(30, 30, 6))]],
  [/mengen/i, [outlined("M12 6H48L43 55H17Z"), accent("M14.700 32H45.300L43 55H17Z")]],
  [/tätigkeiten/i, [accent("M34 3L9 34H27L23 57L50 25H32Z")]],
  [/alltag/i, [outlined("M10 28V54H50V28"), accent("M4 30L30 6L56 30Z"), line("M25 54V41H35V54")]],
  [/^orte$/i, [accent(PIN), outlined(disc(30, 23, 7))]],
];

export function topicSign(topic: string): Mark[] | null {
  return SIGNS.find(([pattern]) => pattern.test(topic))?.[1] ?? null;
}
