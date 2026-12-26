// Antigravity's bells. An agent of Antigravity wakes when a command it left in the background ends,
// and its terminal's sandbox lets that command reach no socket: so each ask has a file in the
// session folder (0700, the user's own) holding only the number of the latest event for the agent,
// and `scripts/askstage wait <file> <number>` ends once the file holds a higher one, or is gone.

import { readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BELL = /^([1-9][0-9]*)-[A-Za-z0-9_-]{1,64}\.bell(?:\.tmp)?$/;

export type BellFiles = {
  /** The ask's bell file; an ask ID's own characters are safe in a name. */
  readonly pathOf: (askId: string) => string;
  /** Whether the ask has a bell. */
  readonly has: (askId: string) => boolean;
  /** Writes the number of the ask's latest event, whole or not at all. */
  readonly ring: (askId: string, seq: number) => void;
  /** Takes the ask's bell away, which ends its waiting command. */
  readonly remove: (askId: string) => void;
  /** Takes every bell of this process away. */
  readonly close: () => void;
};

export type BellFilesOptions = {
  readonly folder: string;
  readonly pid: number;
  /** Makes the session folder, or says why it cannot be used. */
  readonly prepare: () => string | undefined;
  readonly alive: (pid: number) => boolean;
};

export const createBellFiles = ({ folder, pid, prepare, alive }: BellFilesOptions): BellFiles => {
  const made = new Set<string>();
  let ready = false;
  const pathOf = (askId: string) => join(folder, `${pid}-${askId}.bell`);
  const open = () => {
    if (ready) return;
    const problem = prepare();
    if (problem !== undefined) throw new Error(problem);
    // The bells of sessions that ended without taking theirs away.
    for (const name of readdirSync(folder)) {
      const owner = BELL.exec(name);
      if (owner !== null && !alive(Number(owner[1]))) rmSync(join(folder, name), { force: true });
    }
    ready = true;
  };
  const remove = (askId: string) => {
    if (made.delete(askId)) rmSync(pathOf(askId), { force: true });
  };
  return {
    pathOf,
    has: (askId) => made.has(askId),
    ring: (askId, seq) => {
      open();
      const temporary = `${pathOf(askId)}.tmp`;
      rmSync(temporary, { force: true });
      // `wx` creates the file and never follows a link planted at its name.
      writeFileSync(temporary, `${seq}\n`, { mode: 0o600, flag: "wx" });
      made.add(askId);
      renameSync(temporary, pathOf(askId));
    },
    remove,
    close: () => {
      for (const askId of [...made]) remove(askId);
    },
  };
};
