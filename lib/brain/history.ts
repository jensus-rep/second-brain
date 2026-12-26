import { areaTimeline, type Timeline, type TimelineEvent, type TimelinePeriod } from "./content-blocks.ts";
import { buildGlossary, sameTerm, type Glossary } from "./glossary.ts";
import { leadImage } from "./media.ts";
import type { Note, Topic } from "./model.ts";

const THIS_YEAR = new Date().getFullYear();
export const formatYear = (year: number) => year < 0 ? `${-year} v. Chr.` : year < 500 ? `${year} n. Chr.` : String(year);
export const formatEnd = (year: number) => year >= THIS_YEAR ? "heute" : formatYear(year);
export function formatSpan(from: number, to: number) {
  if (to >= THIS_YEAR) return `${formatYear(from)} bis heute`;
  if (from < 0) return to < 0 ? `${-from}–${-to} v. Chr.` : `${formatYear(from)} – ${formatYear(to)}`;
  return `${from}–${formatYear(to)}`;
}
export const formatEvent = (event: TimelineEvent) => (event.approx ? "ca. " : "") + (event.end === undefined || event.end === event.year ? formatYear(event.year) : formatSpan(event.year, event.end));
export const endOf = (event: TimelineEvent) => event.end ?? event.year;
/** Years between two events; 0 while they overlap. */
export const yearsApart = (a: { year: number; end?: number }, b: { year: number; end?: number }) => Math.max(0, a.year - (b.end ?? b.year), b.year - (a.end ?? a.year));

/** What stands behind an event: its own entry with the title image. `lead` marks the one event that stands for the entry. */
export type Moment = { event: TimelineEvent; note?: Note; cover?: { src: string; alt: string }; portrait: boolean; lead: boolean };
export type History = { timeline: Timeline; moments: Moment[]; glossary: Glossary; eventFor: (linkId: string) => number | undefined };

const EVENT_LINK = "event:";

/** The timeline together with the entries it leads to, and every name in it that a text can link. */
export function historyOf(timeline: Timeline, notes: Note[]): History {
  const regions = new Set(timeline.lanes.map(lane => lane.noteId)), known = new Map(notes.filter(note => !note.archived && !regions.has(note.id)).map(note => [note.id, note]));
  // The same choice as in the galleries: the most important event of an entry, the earliest among equals.
  const leads = new Map<string, TimelineEvent>();
  for (const event of timeline.events) {
    const lead = leads.get(event.noteId);
    if (known.has(event.noteId) && (!lead || event.rank < lead.rank || event.rank === lead.rank && event.year < lead.year)) leads.set(event.noteId, event);
  }
  const covers = new Map([...leads.keys()].map(id => [id, leadImage(known.get(id)!.content)]));
  const moments = timeline.events.map((event): Moment => {
    const cover = covers.get(event.noteId);
    return { event, note: known.get(event.noteId), cover: cover ? { src: cover.src, alt: cover.alt } : undefined, portrait: !!cover && /^Porträt\b/.test(cover.alt), lead: leads.get(event.noteId) === event };
  });
  const entries = [...leads.keys()].map(id => known.get(id)!), named = buildGlossary(entries), titles = new Map<string, number>();
  for (const { title } of timeline.events) titles.set(title, (titles.get(title) ?? 0) + 1);
  const events = timeline.events.filter(event => titles.get(event.title) === 1 && !named.entries.some(entry => sameTerm(entry.term, event.title)));
  const glossary = buildGlossary([...entries, ...events.map(event => ({ id: EVENT_LINK + event.id, title: "", terms: [event.title], archived: false }))]);
  return { timeline, moments, glossary, eventFor: link => link.startsWith(EVENT_LINK) ? Number(link.slice(EVENT_LINK.length)) : leads.get(link)?.id };
}

const cache = new WeakMap<Note[], { topics: Topic[]; roots: Map<string, History | null> }>();
/** The history of a Gebiet, read once per state of the collection. */
export function areaHistory(notes: Note[], topics: Topic[], rootId: string): History | null {
  let state = cache.get(notes);
  if (state?.topics !== topics) cache.set(notes, state = { topics, roots: new Map() });
  if (!state.roots.has(rootId)) { const timeline = areaTimeline(notes, topics, rootId); state.roots.set(rootId, timeline && historyOf(timeline, notes)); }
  return state.roots.get(rootId)!;
}

/** A stretch of the chronicle. `beside` names the epochs that run at the same time. */
export type Chapter = { key: string; title: string; from?: number; to?: number; beside: string[]; moments: Moment[] };
const byYear = (a: Moment, b: Moment) => a.event.year - b.event.year || a.event.rank - b.event.rank;

/** One region along its own epochs. An event belongs to the epoch that began last; epochs without events stay visible. */
export function regionChapters(moments: Moment[], periods: TimelinePeriod[], lane: string): Chapter[] {
  const own = periods.filter(period => period.lane === lane).sort((a, b) => a.start - b.start), runs = (period: TimelinePeriod, year: number) => period.start <= year && period.end > year;
  const empty = new Set(own), chapters: { year: number; period?: TimelinePeriod; moments: Moment[] }[] = [];
  for (const moment of moments.filter(item => item.event.lane === lane).sort(byYear)) {
    const year = moment.event.year, period = own.findLast(item => runs(item, year)) ?? own.find(item => item.end === year), last = chapters.at(-1);
    if (last && last.period === period) last.moments.push(moment);
    else chapters.push({ year: period && empty.has(period) ? period.start : year, period, moments: [moment] });
    if (period) empty.delete(period);
  }
  for (const period of empty) chapters.push({ year: period.start, period, moments: [] });
  return chapters.sort((a, b) => a.year - b.year).map(({ year, period, moments: items }) => ({
    key: `${lane}/${year}/${period?.name ?? ""}`, title: period?.name ?? "Übergang", from: period?.start, to: period?.end, moments: items,
    beside: period ? own.filter(item => item !== period && runs(item, Math.max(period.start, year))).map(item => item.name) : [],
  }));
}

// Neutral stretches for all regions together, so that no region's epoch names are applied to the others.
const BANDS: [string, number][] = [["Vor 800 v. Chr.", -800], ["800 v. Chr. bis 500", 500], ["500 bis 1300", 1300], ["1300 bis 1700", 1700], ["1700 bis 1900", 1900], ["Seit 1900", Infinity]];
export function worldChapters(moments: Moment[]): Chapter[] {
  const sorted = [...moments].sort(byYear);
  return BANDS.map(([title, before], index) => ({ key: title, title, beside: [], moments: sorted.filter(({ event }) => event.year < before && event.year >= (BANDS[index - 1]?.[1] ?? -Infinity)) })).filter(chapter => chapter.moments.length);
}
/** What the world view shows before anything is unfolded: the main events, people and turning points. */
export const isMain = ({ event, lead, cover }: Moment) => event.rank === 1 || lead && !!cover;

export type Slice = { from: number; to: number; sides: [Moment[], Moment[]] };
const STEPS = [1000, 500, 100, 50, 10], PER_SIDE = 6;
/** Two regions side by side: equal stretches of time, shorter ones where much happened. */
export function compareSlices(moments: Moment[], [left, right]: [string, string]): Slice[] {
  const sorted = moments.filter(({ event }) => event.lane === left || event.lane === right).sort(byYear);
  const split = (items: Moment[], from: number, step: number): Slice[] => {
    const to = from + STEPS[step], sides: Slice["sides"] = [items.filter(item => item.event.lane === left), items.filter(item => item.event.lane === right)];
    if (Math.max(sides[0].length, sides[1].length) <= PER_SIDE || step === STEPS.length - 1) return [{ from, to, sides }];
    return cut(items, step + 1);
  };
  const cut = (items: Moment[], step: number): Slice[] => {
    const groups = new Map<number, Moment[]>();
    for (const item of items) { const from = Math.floor(item.event.year / STEPS[step]) * STEPS[step]; groups.set(from, [...groups.get(from) ?? [], item]); }
    return [...groups].flatMap(([from, group]) => split(group, from, step));
  };
  return cut(sorted, 0);
}
export const formatSlice = ({ from, to }: Slice) => from < 0 ? to === 0 ? `${-from} v. Chr. bis 0` : `${-from}–${-to} v. Chr.` : `${from}–${to >= THIS_YEAR ? "heute" : to}`;

/** How many years count as "at the same time": the further back, the wider the look around. */
export const reachAround = (year: number) => Math.min(60, Math.max(10, (THIS_YEAR - year) * .03));
/** What happened elsewhere at the same time, the most important first. */
export function sameTime(history: History, { event }: Moment, count = 5): Moment[] {
  const reach = reachAround(event.year);
  // A life or an era overlaps with too much; what counts is near its beginning or its middle.
  const middle = (event.year + endOf(event)) / 2;
  return history.moments.filter(item => item.event.lane !== event.lane && !item.portrait && yearsApart(item.event, event) <= reach)
    .sort((a, b) => a.event.rank - b.event.rank || Math.abs(a.event.year - middle) - Math.abs(b.event.year - middle)).slice(0, count).sort(byYear);
}
/** People who were alive at the same time for at least ten years, from all regions. */
export function contemporaries(history: History, moment: Moment, count = 8): Moment[] {
  const { event } = moment, shared = (item: TimelineEvent) => Math.min(endOf(item), endOf(event)) - Math.max(item.year, event.year);
  return history.moments.filter(item => item.lead && item.portrait && item.note !== moment.note && endOf(item.event) > item.event.year && shared(item.event) >= Math.min(10, endOf(event) - event.year))
    .sort((a, b) => shared(b.event) - shared(a.event)).slice(0, count).sort(byYear);
}
