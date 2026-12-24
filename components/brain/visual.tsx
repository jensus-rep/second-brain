"use client";
import { useRef, useState } from "react";
import { Expand, ImageOff } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { isPrivateImage } from "@/lib/brain/media";
import { DiagramViewer, useLightboxEscape } from "./diagram-viewer";

type FigureProps = { src: string; alt?: string; caption?: string };
// A new address is a new figure: loading errors and the open view start over.
export const Figure = (props: FigureProps) => <FigureView key={props.src} {...props} />;

function FigureView({ src, alt = "Abbildung", caption = "" }: FigureProps) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const zoomRef = useRef<HTMLButtonElement>(null);
  useLightboxEscape(open, () => setOpen(false));
  if (!isPrivateImage(src)) return <span className="figure-unavailable"><ImageOff size={16} />Abbildung bitte über „Bild einfügen“ hochladen.</span>;
  return <figure className="knowledge-figure">
    {failed ? <div className="figure-unavailable"><ImageOff />Diese Abbildung ist nicht verfügbar.</div> : <button ref={zoomRef} type="button" className="figure-zoom" onClick={() => setOpen(true)} aria-label={alt + " vergrößern"}><img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} /><span><Expand size={16} /></span></button>}
    {caption && <figcaption>{caption}</figcaption>}
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="lightbox zoom-lightbox" onCloseAutoFocus={e => { e.preventDefault(); zoomRef.current?.focus(); }}><DialogTitle className="zoom-lightbox-title">{alt}</DialogTitle><DialogDescription className="sr-only">Mit zwei Fingern oder den Zoomtasten vergrößern und durch Ziehen verschieben. Mit Escape schließen.</DialogDescription><DiagramViewer key={src} src={src} alt={alt} />{caption && <p className="zoom-lightbox-caption">{caption}</p>}</DialogContent></Dialog>
  </figure>;
}
