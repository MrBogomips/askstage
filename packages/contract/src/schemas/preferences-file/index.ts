// The preferences file: `preferences.json` in the user's `askstage` folder, written only by
// AskStage. The schema checks the envelope (an object with a version); each key is checked by
// itself, by the board protocol's value schemas, so one bad key never drops the others.

import type { SchemaSet } from "../../versions.ts";
import file from "./file.json" with { type: "json" };

export const PREFERENCES_FILE_VERSION = "1.0";

export const preferencesFileSet: SchemaSet = {
  name: "preferences-file",
  title: "preferences file",
  owner: "ask-core",
  version: PREFERENCES_FILE_VERSION,
  schemas: [file],
};
