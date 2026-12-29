import { z } from "zod";
import { isAllowedDiagram } from "./diagram.ts";
import { diagramForm } from "./diagram-graph.ts";
import { parsePart } from "./figure-parts.ts";
import { isPrivateImage } from "./media.ts";

/**
 * A ```schaubild block: knowledge as a picture, drawn by the app for the width at hand.
 * Labels are plain strings: "Begriff | Erklärung" gives two text levels, a leading "* " puts the accent on it.
 */
export type Item = { titel: string; text: string; betont: boolean };
const label = z.string().trim().min(1).max(160);
const item = z.string().trim().min(1).max(320).transform((value): Item => {
  const betont = value.startsWith("* "), [titel, ...rest] = (betont ? value.slice(2) : value).split(" | ");
  return { titel: titel.trim(), text: rest.join(" | ").trim(), betont };
});
const items = (min: number, max: number) => z.array(item).min(min).max(max);
const share = z.number().min(0).max(100);
const point = z.tuple([share, share]);
const number = z.number().min(-100000).max(100000);

const common = { titel: label.optional(), text: z.string().trim().min(1).max(600).optional() };
const FORMS = [
  z.object({ ...common, form: z.literal("vergleich"), seiten: z.array(z.object({ titel: item, punkte: z.array(label).max(8).default([]) })).min(2).max(4), mitte: z.string().trim().min(1).max(12).optional() }),
  z.object({ ...common, form: z.literal("stufen"), stufen: items(2, 7) }),
  z.object({ ...common, form: z.literal("schichten"), gestalt: z.enum(["block", "pyramide", "trichter", "sanduhr"]).default("block"), schichten: items(2, 7), wasserlinie: z.number().int().min(1).max(6).optional() }),
  z.object({ ...common, form: z.literal("saeulen"), dach: item.optional(), saeulen: items(2, 6), sockel: item.optional() }),
  z.object({ ...common, form: z.literal("ringe"), ringe: items(2, 5) }),
  z.object({ ...common, form: z.literal("schnittmenge"), kreise: items(2, 3), mitte: item, legende: items(1, 4).optional() }),
  z.object({ ...common, form: z.literal("waage"), schwerer: z.enum(["links", "rechts", "gleich"]).default("gleich"), paare: z.array(z.tuple([item, item])).min(1).max(5) }),
  z.object({ ...common, form: z.literal("spektrum"), von: label, bis: label, punkte: z.array(z.object({ bei: share, name: item })).min(1).max(6) }),
  z.object({ ...common, form: z.literal("matrix"), x: label, y: label, felder: z.array(item).length(4) }),
  z.object({ ...common, form: z.literal("raster"), spalten: z.array(label).max(7).default([]), zeilen: z.array(z.object({ titel: item.optional(), felder: z.array(z.string().trim().max(80)).min(1).max(7) })).min(1).max(9) }),
  z.object({ ...common, form: z.literal("zeitachse"), punkte: z.array(z.object({
    zeit: z.string().trim().min(1).max(24), name: item,
    detail: z.object({
      text: z.string().trim().min(1).max(700), ort: label.optional(),
      bild: z.object({ src: z.string().refine(isPrivateImage), alt: label }).optional(),
    }).optional(),
  })).min(2).max(10) }),
  z.object({ ...common, form: z.literal("wirkung"), ursachen: items(1, 5), kern: item, folgen: items(1, 5) }),
  z.object({ ...common, form: z.literal("diagramm"), x: label.optional(), y: label.optional(),
    linien: z.array(z.object({ name: z.string().trim().max(60).optional(), punkte: z.array(point).min(2).max(60), betont: z.boolean().default(false), gestrichelt: z.boolean().default(false), glatt: z.boolean().default(false), namebei: point.optional() })).max(6).default([]),
    punkte: z.array(z.object({ art: z.enum(["punkt", "ring", "kreuz", "quadrat"]).default("punkt"), betont: z.boolean().default(false), orte: z.array(point).min(1).max(80) })).max(8).default([]),
    balken: z.array(z.object({ name: item, wert: share, zahl: z.string().trim().max(16).optional() })).max(14).default([]),
    marken: z.array(z.object({ bei: share, name: label })).max(4).default([]), legende: items(1, 5).optional() }),
  z.object({ ...common, form: z.literal("gleichung"), zeilen: z.array(z.array(item).min(2).max(11)).min(1).max(6) }),
  z.object({ ...common, form: z.literal("spuren"), von: number, bis: number, spalten: z.array(label).max(12).default([]), werte: z.array(number).max(14).default([]),
    spuren: z.array(z.object({ titel: item, balken: z.array(z.object({ von: number, bis: number, name: item, offen: z.boolean().default(false) })).max(12).default([]) })).min(1).max(8),
    marken: z.array(z.object({ bei: number, name: label })).max(4).default([]) }),
  z.object({ ...common, form: z.literal("ablauf"), quelle: z.string().trim().min(1).max(4000) }),
  z.object({ ...common, form: z.literal("bild"), hoehe: z.number().min(40).max(600), teile: z.array(z.string().trim().min(1).max(900)).min(1).max(160), legende: items(1, 9).optional() }),
] as const;
type Still = z.infer<(typeof FORMS)[number]>;
function check(figure: Still, ctx: z.RefinementCtx) {
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  if (figure.form === "bild") figure.teile.forEach((part, index) => { if (!parsePart(part)) issue(`Bildteil ${index + 1} ist unbekannt: ${part.slice(0, 60)}`); });
  if (figure.form === "raster" && figure.zeilen.some(row => row.felder.length !== (figure.spalten.length || figure.zeilen[0].felder.length))) issue("Jede Zeile braucht gleich viele Felder.");
  if (figure.form === "ablauf" && !(isAllowedDiagram(figure.quelle) && diagramForm(figure.quelle))) issue("Der Ablauf ist fehlerhaft geschrieben.");
  if (figure.form === "diagramm" && !figure.linien.length && !figure.punkte.length && !figure.balken.length) issue("Ein Diagramm braucht Linien, Punkte oder Balken.");
  if (figure.form === "spuren" && (figure.bis <= figure.von || figure.spuren.some(track => track.balken.some(bar => bar.bis <= bar.von || bar.von < figure.von || bar.bis > figure.bis)))) issue("Ein Balken liegt außerhalb der Zeitachse.");
}
/** The same picture in several states; the app moves from one to the next. With `regler` they lie on a slider. */
const change = z.object({ ...common, form: z.literal("wandel"), regler: z.string().trim().min(1).max(60).optional(), anfang: z.number().int().min(0).max(23).default(0),
  zustaende: z.array(z.object({ name: z.string().trim().min(1).max(40), text: z.string().trim().min(1).max(400).optional(), bild: z.discriminatedUnion("form", [...FORMS]).superRefine(check) })).min(2).max(24) });
export const figureSchema = z.discriminatedUnion("form", [...FORMS, change]).superRefine((figure, ctx) => {
  if (figure.form !== "wandel") check(figure, ctx);
  else if (figure.anfang >= figure.zustaende.length) ctx.addIssue({ code: "custom", message: "Den Zustand am Anfang gibt es nicht." });
});
export type Figure = z.infer<typeof figureSchema>;
export type FigureOf<F extends Figure["form"]> = Extract<Figure, { form: F }>;
