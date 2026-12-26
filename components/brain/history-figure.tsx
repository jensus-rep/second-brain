import type { TimelineEvent } from "@/lib/brain/content-blocks";

const illustrations = [
  {
    lane: "afrika", title: "Pilgerreise Mansa Musas", year: 1324, file: "mali",
    alt: "Die Reise führt aus dem Reich Mali durch die Sahara nach Kairo und weiter nach Südosten nach Mekka.",
    caption: "Laut dem Gelehrten al-Umari brachten Mansa Musa und sein Gefolge in Kairo so viel Gold in Umlauf, dass sein Wert sank. Die Pfeile zeigen die Reihenfolge der Stationen. Der genaue Weg durch die Sahara ist unsicher.",
    source: "Boston University · Al-Umari", url: "https://www.bu.edu/africa/outreach/teachingresources/history/ancient-to-medieval-history/k_o_mali/",
  },
  {
    lane: "mitteleuropa", title: "Vertrag von Verdun", year: 843, file: "verdun",
    alt: "Das Frankenreich zerfällt in Karls Westreich, Lothars langes Mittelreich und Ludwigs Ostreich. Das Mittelreich reicht von der Nordsee bis nach Italien.",
    caption: "Die drei Enkel Karls des Großen teilten das Reich. Lothar behielt den Kaisertitel. Sein Anteil erstreckte sich zwischen den Reichen seiner Brüder über die Alpen bis nach Italien.",
    source: "Deutsche Biographie · Karolinger", url: "https://www.deutsche-biographie.de/sfz40027.html",
  },
  {
    lane: "amerika", title: "Machu Picchu", year: 1450, file: "terrassen",
    alt: "Im Hangquerschnitt hält eine Stützmauer die Terrasse. Regen sickert durch Erde, Sand und Kies bis zu den groben Steinen.",
    caption: "Die Mauer hält den Boden am Hang. Zwischen den Steinen unter der Pflanzerde kann Regenwasser abfließen. So staut es sich seltener hinter der Mauer.",
    source: "WaterHistory · Entwässerung", url: "https://www.waterhistory.org/histories/machu/machu.pdf#page=4",
  },
  {
    lane: "suedasien", title: "Mohenjo-Daro", year: -2500, file: "indus",
    alt: "Ein Gefälle führt Wasser vom Waschplatz durch die Hauswand in einen gemauerten Kanal unter der Straße.",
    caption: "Folge den blauen Pfeilen. Die Neigung des Bodens leitete das Wasser aus dem Haus. Abnehmbare Deckplatten erleichterten die Reinigung des Straßenkanals.",
    source: "Harappa · Straßenkanäle", url: "https://www.harappa.com/blog/mohenjo-daro-street-drains",
  },
  {
    lane: "ostasien", title: "Kaiserkanal", year: 605, file: "canal",
    alt: "Die orange Route führt vom Jangtse über den Gelben Fluss bei Luoyang nach Norden.",
    caption: "Die blauen Flüsse verlaufen überwiegend von West nach Ost. Der Kanal verband ihre Flusssysteme. So konnten Schiffe Reis nach Norden bringen. Fang beim unteren Pfeil an.",
    source: "UNESCO · The Grand Canal", url: "https://whc.unesco.org/en/list/1443/",
  },
  {
    lane: "nahost", title: "Keilschrift", year: -3200, file: "clay",
    alt: "Eine Griffelkante drückt einen Keil in weichen Ton. Zwei waagerechte und ein senkrechter Abdruck bilden ein Muster.",
    caption: "Die frühesten Zeichen wurden noch eingeritzt. Später drückten Schreiber die Kante eines Schilfgriffels in den Ton. Die Stellung der einzelnen Keile bestimmt die Form des Zeichens.",
    source: "The Met · Cuneiform Messages", url: "https://www.metmuseum.org/-/media/files/learn/for-educators/publications-for-educators/art-of-the-ancient-near-east.pdf#page=30",
  },
];

export function HistoryFigure({ event }: { event: TimelineEvent }) {
  const image = illustrations.find(item => item.lane === event.lane && item.title === event.title && item.year === event.year);
  if (!image) return null;
  return <figure className="tl-illustration">
    <img width={340} height={248} src={`/history/${image.file}.svg`} alt={image.alt} />
    <figcaption>{image.caption}<small>Schema · <a href={image.url} target="_blank" rel="noreferrer">{image.source}</a></small></figcaption>
  </figure>;
}
