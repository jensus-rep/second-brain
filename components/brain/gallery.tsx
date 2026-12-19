"use client";

import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { chronological, noteDates, type NoteDate } from "@/lib/brain/content-blocks";
import { splitNoteTitle } from "@/lib/brain/glossary";
import { leadImage, noteByline, rememberShape } from "@/lib/brain/media";
import type { Note, Topic } from "@/lib/brain/model";
import { getTopicDescendantIds } from "@/lib/brain/topics";
import { useKnowledge } from "./knowledge-context";

// Neutral stretches of time, so that no region's epoch names are applied to all the others.
const BANDS: [string, number][] = [["Vor der Zeitenwende", 1], ["1 bis 1000", 1001], ["1000 bis 1500", 1501], ["1500 bis 1800", 1801], ["Seit 1800", Infinity]];
const GROUP_FROM = 16;
const year = (value: number) => value < 0 ? `${-value} v. Chr.` : String(value);
const span = (date: NoteDate) => (date.approx ? "um " : "") + (date.end === undefined ? year(date.year) : date.year < 0 && date.end < 0 ? `${-date.year}–${-date.end} v. Chr.` : `${year(date.year)}–${date.end}`);

/** Folders of a Gebiet whose notes sit on its timeline: they can be shown as a gallery. */
export function galleryTopics(notes: Note[], topics: Topic[], rootId: string): Topic[] {
  const dates = noteDates(notes);
  return topics.filter(topic => topic.parentId === rootId).filter(topic => {
    const scope = getTopicDescendantIds(topics, topic.id);
    return notes.filter(note => !note.archived && note.topicId && scope.has(note.topicId) && dates.has(note.id)).length >= 3;
  });
}

/** One folder as pictures in the order of time: heads for people, scenes for events. */
export function Gallery({ topic }: { topic: Topic }) {
  const knowledge = useKnowledge()!;
  const { notes, topics } = knowledge.workspace;
  const [wide, setWide] = useState(false);
  const { entry, groups, sequence } = useMemo(() => {
    const scope = getTopicDescendantIds(topics, topic.id), dates = noteDates(notes);
    const own = chronological(notes.filter(note => !note.archived && note.topicId && scope.has(note.topicId)), dates);
    const items = own.filter(note => !note.tags.includes("einstieg")).map(note => {
      const { head, subtitle } = splitNoteTitle(note.title), date = dates.get(note.id);
      return { note, head, subtitle, date, cover: leadImage(note.content), when: noteByline(note.content).split(" · ")[0].replace(/\s*\(.*$/, "") || (date ? span(date) : "") };
    });
    const band = (date?: NoteDate) => date ? BANDS.find(([, before]) => date.year < before)![0] : "Ohne Datum";
    const groups: { title: string; items: typeof items }[] = [];
    for (const item of items) {
      const title = items.length < GROUP_FROM ? "" : band(item.date);
      if (groups.at(-1)?.title === title) groups.at(-1)!.items.push(item); else groups.push({ title, items: [item] });
    }
    return { entry: own.find(note => note.tags.includes("einstieg")), groups, sequence: items.map(item => item.note.id) };
  }, [notes, topics, topic.id]);

  return <div className="gallery" data-shape={wide ? "wide" : "square"}>
    {(topic.description || entry) && <div className="gallery-intro">
      <p>{topic.description}</p>
      {entry && <Button variant="outline" onClick={() => knowledge.openNote(entry.id, [entry.id, ...sequence])}>Überblick lesen<ArrowRight size={16} aria-hidden="true" /></Button>}
    </div>}
    {groups.map(group => <section key={group.title} aria-label={group.title || topic.title}>
      {group.title && <h2>{group.title}</h2>}
      <div className="gallery-grid">{group.items.map(({ note, head, subtitle, cover, when }) => <button key={note.id} type="button" className="gallery-card" onClick={() => knowledge.openNote(note.id, sequence)}>
        <span className="gallery-image">{cover
          ? <img src={cover.src} alt="" loading="lazy" onLoad={event => { const image = event.currentTarget; rememberShape(cover.src, image.naturalWidth, image.naturalHeight); if (image.naturalWidth > image.naturalHeight * 1.25) setWide(true); }} />
          : <span aria-hidden="true">{head.slice(0, 1)}</span>}</span>
        <strong>{head}</strong>
        {when && <small>{when}</small>}
        {subtitle && <span>{subtitle}</span>}
      </button>)}</div>
    </section>)}
  </div>;
}
