// The widths of the list and the chat (FR-8; EXPERIENCE.md, Resizing).

import { PREFERENCE_LIMITS, type Preferences } from "./preferences.ts";

export type Area = keyof Preferences["widths"];

/** The main area keeps at least this much (EXPERIENCE.md, Resizing). */
export const MAIN_MIN_PX = 280;

/** A width within the area's range, and narrow enough to leave the main area its minimum. */
export const clampWidth = (area: Area, wanted: number, room: number): number => {
  const { min, max } = PREFERENCE_LIMITS.widths[area];
  return Math.round(Math.max(min, Math.min(max, room, wanted)));
};
