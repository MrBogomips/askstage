// The activation screen's once-a-day rule (Issue #171). The session process keeps a small file of
// its own, `state.json`, beside `preferences.json` (same folder, same way of writing; AD-11; threat
// model, T-11): when AskStage last started a board and when the activation screen was last shown.
// It is not a preference: the board cannot read or change it. `decideActivation` is pure; the rest
// is file I/O that never throws: a missing, unreadable or malformed file means "show", and a failed
// write is reported and changes nothing else.

import { dirname, join } from "node:path";
import { userConfigPath } from "./config-files.ts";
import type { Clock } from "./core/index.ts";
import type { Environment } from "./notifier/index.ts";
import { readNow, writeUserFile } from "./preferences-file.ts";

const FILE = "state.json";

/** What the file holds: both are instants (milliseconds since the epoch), kept as ISO timestamps. */
export type ActivationState = {
  readonly lastStart?: number;
  readonly lastShown?: number;
};

/** A timestamp as `Date#toISOString` writes it, and nothing else; its instant, or undefined. */
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const instantOf = (value: unknown): number | undefined => {
  if (typeof value !== "string" || !ISO.test(value)) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
};

/** The file's text as a state: each field kept when valid, dropped when not; none for non-JSON. */
export const parseActivationState = (text: string): ActivationState => {
  let held: unknown;
  try {
    held = JSON.parse(text);
  } catch {
    return {};
  }
  if (typeof held !== "object" || held === null || Array.isArray(held)) return {};
  const record = held as Record<string, unknown>;
  const lastStart = instantOf(record.lastStart);
  const lastShown = instantOf(record.lastShown);
  return {
    ...(lastStart === undefined ? {} : { lastStart }),
    ...(lastShown === undefined ? {} : { lastShown }),
  };
};

const sameLocalDay = (a: number, b: number): boolean => {
  const first = new Date(a);
  const second = new Date(b);
  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  );
};

/**
 * Whether the activation screen shows at `now`: when it was not last shown on the machine's local
 * calendar day, and the state to keep afterwards.
 */
export const decideActivation = (
  state: ActivationState,
  now: number,
): { readonly show: boolean; readonly next: ActivationState } => {
  const show = state.lastShown === undefined || !sameLocalDay(state.lastShown, now);
  return { show, next: { lastStart: now, lastShown: show ? now : state.lastShown } };
};

const textOf = (state: ActivationState): string => {
  const fields: Record<string, string> = {};
  if (state.lastStart !== undefined) fields.lastStart = new Date(state.lastStart).toISOString();
  if (state.lastShown !== undefined) fields.lastShown = new Date(state.lastShown).toISOString();
  return `${JSON.stringify(fields, null, 2)}\n`;
};

export type ActivationOptions = {
  readonly env: Environment;
  readonly clock: Clock;
  readonly report: (error: unknown) => void;
  /** The account the file must belong to: this process's by default. Only tests give another. */
  readonly uid?: number;
};

/**
 * The rule as the board host calls it, once for each opening of a board: true when the activation
 * screen shows. Records the showing and the start; with no folder in the environment it shows
 * every time. Never throws.
 */
export const activationRule = ({
  env,
  clock,
  report,
  uid = process.getuid?.(),
}: ActivationOptions): (() => boolean) => {
  const config = userConfigPath(env);
  const path = config === undefined ? undefined : join(dirname(config), FILE);
  return () => {
    try {
      const file = path === undefined ? undefined : readNow(path, uid);
      const held = file?.kind === "read" ? parseActivationState(file.text) : {};
      const { show, next } = decideActivation(held, clock.now());
      if (path !== undefined) writeUserFile(path, textOf(next)).catch(report);
      return show;
    } catch (error) {
      report(error);
      return true;
    }
  };
};
