// The shell document the board link serves: made by `@askstage/view` at build time and handed to
// the host by the session process's entry point, so that no unit of the server imports the shell's
// code (docs/spine.md). Its policy admits its own inline script and style by hash, and frames only
// this listener's page tickets, at the origin the request named (claim B5).

import { boardPagePolicy } from "@askstage/contract";

/** The shell's document and the SHA-256 digests, in lowercase hex, of its inline script and style. */
export type BoardShell = {
  readonly html: string;
  readonly scripts: readonly string[];
  readonly styles: readonly string[];
};

/**
 * The shell's policy for a request whose `Host` the gate has passed: a loopback name or the
 * configured LAN address or name, so the origin is `http://` plus it. A `Host` the policy would not take frames nothing.
 */
export const shellPolicy = (shell: BoardShell, host: string | undefined): string => {
  const digests = { scripts: shell.scripts, styles: shell.styles };
  try {
    return boardPagePolicy({ ...digests, origin: `http://${host ?? ""}` });
  } catch {
    return boardPagePolicy(digests);
  }
};
