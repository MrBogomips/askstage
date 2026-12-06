// The folder the session process shows for its project when the host gave none: the start script
// runs outside the project.

import { isAbsolute } from "node:path";

const printable = (text: string): boolean =>
  [...text].every((character) => {
    const code = character.charCodeAt(0);
    return code > 31 && code !== 127;
  });

/**
 * The folder shown for the project when `CLAUDE_PROJECT_DIR` is unset: the directory the start
 * script was called from, which it names in `ASKSTAGE_CALLER_CWD` because it runs Node in the plugin
 * root. Display only; the session project root never comes from it. A value that is not an
 * absolute single-line path is ignored, and the working folder stands in.
 */
export const callerFolder = (
  env: Readonly<Record<string, string | undefined>>,
  cwd: string,
): string => {
  const named = env.ASKSTAGE_CALLER_CWD;
  return named !== undefined && isAbsolute(named) && printable(named) ? named : cwd;
};
