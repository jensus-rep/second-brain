export const formatNumber = (value: number) => value.toLocaleString("de-DE");
/** „1 Karte“, „12 Karten“ */
export const plural = (value: number, one: string, many: string) => `${formatNumber(value)} ${value === 1 ? one : many}`;
