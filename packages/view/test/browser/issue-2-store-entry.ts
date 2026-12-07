// The shell's preference store as the browser runs it, for Issue #2's test: the shell has no hook for
// tests, so the test bundles the store's own module and puts one store in the page, bound to the
// shell's socket by the test. Bundled by `issue-2.browser.ts`; not a test.

import { createPreferenceStore } from "../../src/shell/preferences.ts";

declare global {
  var __prefs: ReturnType<typeof createPreferenceStore>;
}

globalThis.__prefs = createPreferenceStore();
