"use client";

import type { CSSProperties } from "react";
import type { Pages } from "./use-pages";

/** Where the reader is: a thin line that fills page by page. */
export function PageLine({ pages: { index, count } }: { pages: Pages }) {
  return count > 1 ? <span className="page-line" role="img" aria-label={`Seite ${index + 1} von ${count}`} style={{ "--page": (index + 1) / count } as CSSProperties} /> : null;
}
