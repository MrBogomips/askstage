// ask-core's Clock port (ask-lifecycle, design decision 3), with the runtime's `Date` and
// `setTimeout`: the core's time and the grace timer, so ask-core itself stays runtime-neutral
// (AD-1). The session process gives it to ask-core (task 5.3).

import type { Clock } from "./core/index.ts";

export const systemClock: Clock = {
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};
