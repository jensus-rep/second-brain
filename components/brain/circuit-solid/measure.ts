import type { PartKind } from "@/lib/brain/circuit";

// What the drawing on top of the solid models has to know about them, without loading the models themselves.

/**
 * How far something above the table moves up the screen, per unit of height. The camera leans back a little and the
 * picture is stretched by the same amount, so the table itself stays exactly the grid that is clicked on.
 */
export const LEAN = 0.44;
/** Height of the display of a meter above the table. */
export const DISPLAY = 10;
/** Space from the centre of a level part to the middle of the name above it. */
export const NAME_ABOVE: Partial<Record<PartKind, number>> = { schalter: 54, voltmeter: 47, amperemeter: 47, lampe: 43, led: 38, motor: 43, kondensator: 37, umschalter: 48, wechselquelle: 43, poti: 40, summer: 38, taster: 40 };
