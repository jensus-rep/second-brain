import type { FigureOf } from "./figure-schema.ts";
import { timelineLibrary } from "./timeline-library.ts";
import type { Language } from "./vocabulary.ts";

export type TimelineDetail = {
  title: string;
  when: string;
  place?: string;
  image?: { src: string; alt: string };
  text: string;
  source?: string;
  language?: Language;
  illustrated?: boolean;
};

const campaign: TimelineDetail[] = [
  {
    title: "Granikos", when: "334 v. Chr.", place: "Nordwestanatolien",
    image: { src: "/history/granikos.webp", alt: "Makedonische Reiter durchqueren den Granikos. Am gegenüberliegenden Ufer wartet die persische Reiterei." },
    text: "Am Fluss Granikos besiegt Alexander das Heer der persischen Statthalter. Damit ist der Weg zu den griechischen Küstenstädten Kleinasiens frei. Ein Jahr später stellt sich ihm bei Issos der Großkönig selbst entgegen.",
    source: "https://www.livius.org/articles/battle/granicus",
  },
  {
    title: "Issos", when: "333 v. Chr.", place: "Golf von İskenderun, heutige Türkei",
    image: { src: "/history/issos.webp", alt: "Dareios im Streitwagen auf der schmalen Ebene zwischen dem Mittelmeer und dem Amanosgebirge." },
    text: "Zwischen Meer und Bergen hat Dareios III. kaum Platz, um sein großes Heer zu entfalten. Alexander greift mit der Reiterei an. Dareios flieht. Für die nächste Schlacht bei Gaugamela wählt er eine weite Ebene.",
    source: "https://www.livius.org/articles/battle/issus",
  },
  {
    title: "Gaugamela", when: "331 v. Chr.", place: "Norden des heutigen Irak",
    image: { src: "/history/gaugamela.webp", alt: "Makedonische Reiter vor den weit auseinandergezogenen Schlachtreihen auf der Ebene von Gaugamela." },
    text: "Auf der weiten Ebene hat Dareios diesmal Platz für Reiter und Streitwagen. Als sich in der persischen Linie eine Lücke öffnet, stößt Alexander mit seiner Reiterei vor. Dareios flieht erneut. Bald darauf zieht Alexander in Babylon ein.",
    source: "https://www.livius.org/articles/battle/gaugamela-331-bce",
  },
  {
    title: "Hydaspes", when: "326 v. Chr.", place: "Fluss Jhelum, heutiges Pakistan",
    image: { src: "/history/hydaspes.webp", alt: "Ein Kriegselefant des Königs Poros am regenreichen Hydaspes." },
    text: "König Poros bewacht mit Kriegselefanten das Flussufer. Alexander setzt weiter flussaufwärts über und besiegt ihn. Erst später, am Fluss Hyphasis, weigern sich seine erschöpften Soldaten, weiter nach Osten zu ziehen.",
    source: "https://www.livius.org/articles/battle/hydaspes",
  },
  {
    title: "Babylon", when: "323 v. Chr.", place: "Am Euphrat, heutiger Irak",
    image: { src: "/history/babylon.webp", alt: "Blick über die Dächer von Babylon und den Euphrat im Abendlicht." },
    text: "Zurück in Babylon plant Alexander einen Feldzug nach Arabien. Dann erkrankt er schwer und stirbt mit 32 Jahren. Wer sein riesiges Reich regieren soll, bleibt offen. Seine Feldherren kämpfen jahrzehntelang um die Nachfolge.",
    source: "https://www.livius.org/sources/content/arrian/anabasis/the-death-of-alexander",
  },
];

/** Match the existing campaign by events and dates, independent of note IDs and emphasis. */
export function timelineDetails(figure: FigureOf<"zeitachse">) {
  const events = figure.punkte.map(({ zeit, name }) => campaign.find(event =>
    event.title === name.titel && (event.when === zeit || event.when === zeit + " v. Chr.")));
  const isCampaign = events.some(event => event?.title === "Granikos" || event?.title === "Gaugamela");
  const series = timelineLibrary.find(item => item.heading === figure.titel);
  return figure.punkte.map(({ name, zeit, detail }, index): TimelineDetail | undefined => {
    const title = name.titel;
    if (detail) return { title, when: zeit, place: detail.ort, text: detail.text, image: detail.bild };
    if (isCampaign && events[index]) return { ...events[index], illustrated: true };
    const event = series?.events.find(([date, label]) => date === zeit && label === title);
    if (!series || !event) return;
    const [, , file, alt, text, source] = event;
    const when = series.bce && !zeit.endsWith("v. Chr.") ? zeit + " v. Chr." : zeit;
    return { title, when, place: series.subject, text, source, language: series.language,
      image: { src: "/timelines/" + file + ".webp", alt }, illustrated: true };
  });
}
