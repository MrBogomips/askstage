// ask-core's Clock port, with the runtime's `Date` and `setTimeout`: the core's time and the grace
// timer, so ask-core itself stays runtime-neutral. The session process gives it to ask-core.

import type { Clock } from "./core/index.ts";

export const systemClock: Clock = {
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};
