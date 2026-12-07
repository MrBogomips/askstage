// The board listener's ports: `127.0.0.1`, and with LAN access on the one configured address too,
// never every interface; the first free port of the range. Session processes share the range, so a
// taken port is the next session's cue to try the following one. One `http.Server` listens on one
// address, so the two addresses are two servers on the same port.

import { createServer, type Server } from "node:http";
import { BOARD_HOST } from "@askstage/contract";

export type PortRange = { readonly first: number; readonly last: number };

/** No port of the range was free. */
export class NoFreePortError extends Error {
  override readonly name = "NoFreePortError";
  readonly code = "NO_FREE_PORT";
  constructor(range: PortRange) {
    super(`no free port in ${range.first}-${range.last} on ${BOARD_HOST}`);
  }
}

// One attempt, which leaves no listener behind whichever way it ends.
const listenOn = (server: Server, port: number, host: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const failed = (error: Error) => {
      server.off("listening", listened);
      reject(error);
    };
    const listened = () => {
      server.off("error", failed);
      resolve();
    };
    server.once("error", failed);
    server.once("listening", listened);
    server.listen({ port, host, exclusive: true });
  });

const codeOf = (error: unknown): string | undefined => {
  const code = error instanceof Error ? (error as { code?: unknown }).code : undefined;
  return typeof code === "string" ? code : undefined;
};

const inUse = (error: unknown): boolean => codeOf(error) === "EADDRINUSE";

/** What `listen` opened. */
export type Listening = {
  readonly port: number;
  /** The servers, one for each address: loopback first. */
  readonly servers: readonly Server[];
  /** Whether the LAN address is served: bound too, or the loopback address itself. */
  readonly lan: boolean;
  /** Why the LAN address could not be bound (the system's error code), when it was asked for and not bound. */
  readonly lanFailure?: string;
};

// Whether the system lets a server bind the address at all, tried on a port it chooses: undefined
// if it does, else the error code. Without it, a port-taken error on the LAN address could mean an
// address that is not this machine's (Bun says EADDRINUSE for that, Node EADDRNOTAVAIL).
const unusable = async (address: string): Promise<string | undefined> => {
  const probe = createServer();
  try {
    await listenOn(probe, 0, address);
    return undefined;
  } catch (error) {
    return codeOf(error) ?? "UNKNOWN";
  } finally {
    await stop(probe);
  }
};

/**
 * Listens on the first port of the range that is free on `127.0.0.1` and, when `lan` names an
 * address other than it, on that address too, and returns what it opened; a port taken on either
 * address is skipped, and the loopback server of that attempt is released. A LAN address the system
 * cannot bind (it is not an address of this machine, say) is not an error: loopback stays open and
 * `lanFailure` says why. Any other failure throws.
 */
export const listen = async (
  make: () => Server,
  range: PortRange,
  lan?: string,
): Promise<Listening> => {
  const lanFailure = lan === undefined || lan === BOARD_HOST ? undefined : await unusable(lan);
  const wanted = lanFailure === undefined && lan !== BOARD_HOST ? lan : undefined;
  const failed = lanFailure === undefined ? {} : { lanFailure };
  for (let port = range.first; port <= range.last; port += 1) {
    const loopback = make();
    try {
      await listenOn(loopback, port, BOARD_HOST);
    } catch (error) {
      if (!inUse(error)) throw error;
      continue;
    }
    if (wanted === undefined) {
      // The loopback address is the LAN address: one listener serves both.
      return { port, servers: [loopback], lan: lan === BOARD_HOST, ...failed };
    }
    const wide = make();
    try {
      await listenOn(wide, port, wanted);
    } catch (error) {
      // Either way this attempt's loopback server goes: nothing is left listening.
      await stop(loopback);
      if (!inUse(error)) throw error;
      continue;
    }
    return { port, servers: [loopback, wide], lan: true };
  }
  throw new NoFreePortError(range);
};

/** Stops listening and ends every connection the server still holds. */
export const stop = (server: Server): Promise<void> =>
  new Promise((resolve) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close(() => resolve());
    server.closeAllConnections();
  });
