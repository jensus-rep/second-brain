"use client";

import { Button } from "@/components/ui/button";
import { useMedia } from "@/hooks/use-media";
import type { Script } from "@/lib/brain/model";
import { readingMinutes } from "@/lib/brain/reading-time";
import { EntryPicture } from "./entry-parts";

/** The scripts of a Gebiet as numbered chapters, with their pictures where there is room; the one to read next is dark. */
export function AreaScript({ scripts, onRead }: { scripts: Script[]; onRead: (scriptId: string, chapterId?: string) => void }) {
  const pictures = useMedia("(width >= 840px)");
  return <>{scripts.map(script => {
    const here = Math.max(0, script.chapters.findIndex(chapter => chapter.id === script.readingPosition?.chapterId)), started = !!script.readingPosition;
    return <section key={script.id} className="sb-script" aria-label={script.title}>
      {scripts.length > 1 && <h2>{script.title}</h2>}
      <ol className={"sb-chapters" + (pictures ? " is-gallery" : "")}>{script.chapters.map((chapter, index) => <li key={chapter.id}><button type="button" aria-current={index === here ? "step" : undefined} onClick={() => onRead(script.id, index === here ? undefined : chapter.id)}>
        {pictures && <EntryPicture content={chapter.content} fallback={index + 1} />}<b>{index + 1}</b><span>{chapter.title}</span><small>{readingMinutes(chapter.content)} Min.</small>
      </button></li>)}</ol>
      <Button className="sb-big" onClick={() => onRead(script.id)}>{started ? <>Weiterlesen <em>Kapitel {here + 1}</em></> : "Lesen"}</Button>
    </section>;
  })}</>;
}
