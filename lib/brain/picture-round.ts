import { fencedBlocks, parseBlock } from "./content-blocks.ts";
import { shuffled } from "./lesson.ts";
import { timelineDetails, type TimelineDetail } from "./timeline-details.ts";

export type Picture = TimelineDetail & { image: { src: string; alt: string }; label: string; clue: string };
export type PictureSeries = { heading: string; scenes: Picture[] };

// The order is the one the learner saw. Never infer chronology from free-form dates.
export function pictureSeries(content: string): PictureSeries[] {
  if (!content.includes("zeitachse")) return [];
  return fencedBlocks(content, "schaubild").flatMap(source => {
    if (!source.includes("zeitachse")) return [];
    const result = parseBlock("schaubild", source);
    if (!result.ok || result.data.form !== "zeitachse") return [];
    const figure = result.data;
    const cards = timelineDetails(figure);
    const scenes = cards.flatMap((card, index): Picture[] => {
      if (!card?.image || !card.illustrated) return [];
      const clue = figure.punkte[index].name.text ?? "";
      const repeated = cards.some(other => other !== card && other?.title === card.title);
      const label = repeated ? card.title + " · " + (clue || card.when) : card.title;
      return [{ ...card, image: card.image, label, clue }];
    });
    if (new Set(scenes.map(item => item.image.src)).size !== scenes.length ||
        new Set(scenes.map(item => item.label)).size !== scenes.length || !scenes.length) return [];
    return [{ heading: figure.titel || "Zeitachse", scenes }];
  });
}

export function pictureRound(series: PictureSeries[], round: number) {
  const groups = series.filter(group => group.scenes.length >= 3);
  if (!groups.length) return null;
  const { heading, scenes } = groups[round % groups.length];
  const turn = Math.floor(round / groups.length);
  const target = scenes[turn % scenes.length];
  const seed = heading + round;
  const distractors = shuffled(scenes.filter(item => item !== target), seed).slice(0, 2);
  const choices = shuffled([target, ...distractors], seed + "choice");
  const order = scenes.filter(item => choices.includes(item));
  const options = shuffled(order, seed + "order");
  if (options.every((item, index) => item === order[index])) options.push(options.shift()!);
  return { heading, target, choices, order, options };
}
