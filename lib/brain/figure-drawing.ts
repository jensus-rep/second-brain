import { drawDiagram } from "./diagram-drawing.ts";
import { diagramForm } from "./diagram-graph.ts";
import { shifted, type Drawing } from "./diagram-marks.ts";
import type { Measure } from "./diagram-text.ts";
import { drawChart, drawEquation, drawPicture, drawTracks } from "./figure-charts.ts";
import { drawComparison, drawDates, drawEffect, drawGrid, drawLayers, drawMatrix, drawOverlap, drawPillars, drawRings, drawScale, drawSpectrum, drawStairs } from "./figure-forms.ts";
import type { Figure, FigureOf } from "./figure-schema.ts";

export function drawFigure(figure: Figure, width: number, measure: Measure): Drawing {
  const space = Math.max(240, Math.floor(width));
  switch (figure.form) {
    case "vergleich": return drawComparison(figure, space, measure);
    case "stufen": return drawStairs(figure, space, measure);
    case "schichten": return drawLayers(figure, space, measure);
    case "saeulen": return drawPillars(figure, space, measure);
    case "ringe": return drawRings(figure, space, measure);
    case "schnittmenge": return drawOverlap(figure, space, measure);
    case "waage": return drawScale(figure, space, measure);
    case "spektrum": return drawSpectrum(figure, space, measure);
    case "matrix": return drawMatrix(figure, space, measure);
    case "raster": return drawGrid(figure, space, measure);
    case "zeitachse": return drawDates(figure, space, measure);
    case "wirkung": return drawEffect(figure, space, measure);
    case "diagramm": return drawChart(figure, space, measure);
    case "gleichung": return drawEquation(figure, space, measure);
    case "spuren": return drawTracks(figure, space, measure);
    case "ablauf": return drawDiagram(diagramForm(figure.quelle)!, space, measure);
    case "bild": return drawPicture(figure, space, measure);
    case "wandel": return drawStates(figure, space, measure)[figure.anfang];
  }
}

/** All states of a changing figure on sheets of one size, so nothing below them jumps. */
export function drawStates(figure: FigureOf<"wandel">, width: number, measure: Measure): Drawing[] {
  const drawings = figure.zustaende.map(state => drawFigure(state.bild, width, measure)), full = Math.max(...drawings.map(drawing => drawing.width)), height = Math.max(...drawings.map(drawing => drawing.height));
  return drawings.map(drawing => ({ width: full, height, marks: shifted(drawing.marks, (full - drawing.width) / 2, 0) }));
}
