"use client";

import Image from "next/image";
import { useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Images, RotateCcw, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Note } from "@/lib/brain/model";
import { markPracticed } from "@/lib/brain/guided-reading";
import { tutorDate } from "@/lib/brain/learning-tutor";
import { pictureRound, pictureSeries, type Picture } from "@/lib/brain/picture-round";
import { useKnowledge } from "./knowledge-context";
import { usePreviewBack } from "./use-preview-back";

export function PicturePractice({ note }: { note: Note }) {
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const series = useMemo(() => pictureSeries(note.content), [note.content]);
  const preview = usePreviewBack(() => setOpen(false));
  const game = open ? pictureRound(series, round) : null;
  if (!series.some(group => group.scenes.length >= 3)) return null;
  return <Dialog open={open} onOpenChange={show => {
    if (show) {
      preview.begin();
      setRound(previous => Math.max(previous, Math.floor(Date.parse(tutorDate()) / 86400000)));
      setOpen(true);
    }
    else preview.close();
  }}>
    <DialogTrigger asChild><Button variant="outline" className="picture-start"><Images />Mit Bildern üben</Button></DialogTrigger>
    {game && <DialogContent className="picture-dialog" aria-describedby={undefined}>
      <PictureGame key={round} game={game} note={note} again={() => setRound(round + 1)} close={() => preview.close()} />
    </DialogContent>}
  </Dialog>;
}

function PictureGame({ game, note, again, close }: {
  game: NonNullable<ReturnType<typeof pictureRound>>; note: Note; again: () => void; close: () => void;
}) {
  const { target, choices, order, options } = game;
  const { save, saving } = useKnowledge()!;
  const [answer, setAnswer] = useState<Picture>();
  const [sorting, setSorting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const checked = sorting ? picked.length === order.length : !!answer;
  const correct = sorting ? order.every((item, i) => item.label === picked[i]) : answer?.label === target.label;
  function reset(next: boolean) {
    setSorting(next);
    setPicked([]);
    setAnswer(undefined);
    if (body.current) body.current.scrollTop = 0;
    body.current?.focus({ preventScroll: true });
  }
  async function finish() {
    const ok = await save(state => markPracticed(state, note), "");
    setFailed(!ok);
    if (ok) { setDone(true); body.current?.focus(); }
  }
  return <>
    <header>
      <span>{game.heading} · {sorting ? "2" : "1"} von 2</span>
      <DialogTitle>{done ? "Bildrunde abgeschlossen" : sorting ? "Was kam zuerst?" : target.language ? "Was passt zum Bild?" : "Welche Station ist das?"}</DialogTitle>
    </header>
    <div className="picture-body" ref={body} tabIndex={-1}>
      {done ? <div className="picture-result"><Check />Du hast die Bilder zugeordnet und die Reihenfolge geprüft.</div> :
        !sorting ? <>
          <Image unoptimized width={502} height={300} className="picture-question" src={target.image.src}
            alt={checked || !target.image.alt.toLowerCase().includes(target.title.toLowerCase()) ? target.image.alt : target.clue || "Szene der Zeitachse"} />
          {target.clue && !checked && <details className="picture-hint"><summary>Hinweis anzeigen</summary>{target.clue}</details>}
          <div className="tap-options" role="group" aria-label="Antworten">
            {choices.map((item, i) => <button key={item.label} disabled={checked}
              data-state={answer && (item === target ? "right" : item.label === answer.label ? "wrong" : undefined)}
              onClick={() => setAnswer(item)}><span aria-hidden="true">{answer && item === target ? <Check /> : item.label === answer?.label ? <X /> : "ABC"[i]}</span>{item.label}</button>)}
          </div>
        </> : <>
          <DialogDescription>Tippe die drei Bilder in der Reihenfolge der Zeitachse an.</DialogDescription>
          <div className="picture-order">
            {options.map(item => {
              const index = picked.indexOf(item.label);
              return <button type="button" key={item.label} disabled={index >= 0 || checked}
                onClick={() => setPicked([...picked, item.label])}>
                <Image unoptimized width={100} height={64} src={item.image.src} alt="" />
                <strong>{item.label}</strong><span>{index >= 0 ? index + 1 : "+"}</span>
              </button>;
            })}
          </div>
          {!checked && <Button variant="ghost" disabled={!picked.length} onClick={() => setPicked(picked.slice(0, -1))}><Undo2 />Letztes Bild zurücknehmen</Button>}
        </>}
      {!done && checked && <div className="tap-feedback" data-correct={correct} role="status"
        ref={node => { node?.scrollIntoView({ block: "nearest" }); }}>
        <strong>{correct ? "Richtig!" : "Noch nicht ganz"}</strong>
        {sorting ? <ol>{order.map(item => <li key={item.label}>{item.when} · {item.label}</li>)}</ol>
          : <><p><b>{target.label}</b> · {target.when}</p><p>{target.text}</p></>}
      </div>}
      {failed && <p role="alert">Speichern fehlgeschlagen. Bitte versuche den Abschluss erneut.</p>}
    </div>
    {(checked || done) && <footer>
      {done ? <><Button variant="ghost" onClick={again}><RotateCcw />Neue Runde</Button><Button onClick={close}>Zum Eintrag</Button></> :
        <>{!correct && <Button variant="ghost" disabled={saving} onClick={() => reset(sorting)}><RotateCcw />Nochmal</Button>}
          {sorting ? <Button disabled={saving} onClick={finish}>Abschließen<Check /></Button> :
            <Button onClick={() => reset(true)}>Weiter<ArrowRight /></Button>}</>}
    </footer>}
  </>;
}
