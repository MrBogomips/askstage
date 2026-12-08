// The session process as the browser tests start it: the real entry point with one difference, a
// document opener that starts nothing, so a test never opens a file in an application of the
// machine, and never depends on which opener the machine has. It answers "asked", as the system's
// would, and appends the path it was asked for to the file the test names in `ASKSTAGE_TEST_OPENED`.
// That variable is read here only: the production entry (`main.ts`) takes no opener from anywhere,
// and nothing of this file is in the release bundle (threat model, T-16). Not a test.

import { appendFileSync } from "node:fs";
import type { DocumentOpener } from "../src/notifier/index.ts";
import { startEntryPoint } from "../src/session-entry.ts";

const record = process.env.ASKSTAGE_TEST_OPENED;

const standIn: DocumentOpener = {
  open: async (path) => {
    if (record !== undefined) appendFileSync(record, `${path}\n`);
    return "asked";
  },
};

startEntryPoint({ documentOpener: standIn });
