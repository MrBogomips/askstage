// The session process as the browser tests start it: the real entry point with one difference, a
// document opener that starts nothing, so a test never opens a file in an application of the
// machine, and never depends on which opener the machine has. It answers "asked", as the system's
// would, and appends the path it was asked for to the file the test names in `ASKSTAGE_TEST_OPENED`.
// Showing a saved session picture (Issue #92) is stood in the same way: the file named in
// `ASKSTAGE_TEST_REVEAL` holds, as JSON and read at each use, how the machine would show a picture
// (`{"as": "file" | "folder" | "none", "outcome": "asked" | "failed"}`, `none` when the file is
// missing), and the path shown is appended to the file named in `ASKSTAGE_TEST_REVEALED`.
// Those variables are read here only: the production entry (`main.ts`) takes no opener from anywhere,
// and nothing of this file is in the release bundle (threat model, T-16). Not a test.

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import type { RevealAs } from "@askstage/contract";
import type { DocumentOpener, DocumentOpening } from "../src/notifier/index.ts";
import { startEntryPoint } from "../src/session-entry.ts";

const record = process.env.ASKSTAGE_TEST_OPENED;
const revealControl = process.env.ASKSTAGE_TEST_REVEAL;
const revealRecord = process.env.ASKSTAGE_TEST_REVEALED;

type RevealMode = { readonly as?: RevealAs | "none"; readonly outcome?: DocumentOpening };

const revealMode = (): RevealMode =>
  revealControl !== undefined && existsSync(revealControl)
    ? (JSON.parse(readFileSync(revealControl, "utf8")) as RevealMode)
    : { as: "none" };

const standIn: DocumentOpener = {
  open: async (path) => {
    if (record !== undefined) appendFileSync(record, `${path}\n`);
    return "asked";
  },
  revealAs: () => {
    const { as } = revealMode();
    return as === "file" || as === "folder" ? as : undefined;
  },
  reveal: async (path) => {
    if (revealRecord !== undefined) appendFileSync(revealRecord, `${path}\n`);
    return revealMode().outcome ?? "asked";
  },
};

startEntryPoint({ documentOpener: standIn });
