/**
 * Names the data rules this build was made with (set in next.config.ts). Data that was checked with
 * the same rules, by the server or on the last visit, needs no second check at the start.
 */
export const SCHEMA_STAMP: string = process.env.BRAIN_SCHEMA_STAMP ?? "";
export const SCHEMA_HEADER = "X-Brain-Schema";
export const checkedWithSameRules = (stamp: string | null | undefined) => SCHEMA_STAMP !== "" && stamp === SCHEMA_STAMP;
