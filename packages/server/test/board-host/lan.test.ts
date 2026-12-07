import { describe, expect, test } from "bun:test";
import { createServer } from "node:http";
import { connect } from "node:net";
import { networkInterfaces } from "node:os";
import { BOARD_HOST, BOARD_RESPONSES } from "@askstage/contract";
import { listen } from "../../src/board-host/listener.ts";
import {
  connectBoard,
  freeRange,
  holdPort,
  openSocket,
  PAGE_FILE,
  PLAIN,
  pagedAsk,
  release,
  request,
  startHost,
  version,
} from "./helpers.ts";

// LAN access (threat model, T-8; claim C3, the LAN half): one explicit setting in the per-user file
// adds one address, and optionally one name, to the loopback listener and to the Host check. The
// board link the agent receives names the LAN host; the launch link stays on 127.0.0.1.

const NAME = "askstage.lan";
const LAN = { address: "127.0.0.1", name: NAME } as const;

const connects = (host: string, port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect({ host, port });
    socket.setTimeout(1_000, () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });

const bindable = (address: string): boolean => {
  try {
    Bun.listen({ hostname: address, port: 0, socket: { data: () => undefined } }).stop(true);
    return true;
  } catch {
    return false;
  }
};

/** Addresses of this machine other than 127.0.0.1 that a listener can bind, as this test run finds them. */
const otherAddresses = (): string[] => {
  const found = Object.values(networkInterfaces())
    .flat()
    .filter((entry) => entry !== undefined && !entry.internal && entry.family === "IPv4")
    .map((entry) => entry?.address ?? "");
  return [...found, "::1", "127.0.0.2"].filter(bindable).filter((a) => a !== BOARD_HOST);
};
const OTHERS = otherAddresses();

const hostOf = (address: string): string => (address.includes(":") ? `[${address}]` : address);

describe("C3 (LAN half): LAN access off", () => {
  test("the link names 127.0.0.1, and the name and the address are refused", async () => {
    const t = startHost({ ports: await freeRange(1) });
    try {
      const { port, link } = await t.ask();
      expect(link.startsWith(`http://127.0.0.1:${port}/b/`)).toBe(true);
      const path = new URL(link).pathname + new URL(link).search;
      expect((await request(port, path)).status).toBe(200);
      for (const host of [`${NAME}:${port}`, `192.168.1.20:${port}`]) {
        expect((await request(port, path, { host })).status).toBe(BOARD_RESPONSES.refused.status);
      }
      expect(t.noticed).toEqual([]);
    } finally {
      await t.host.close();
    }
  });

  test("a project file's lan does not turn it on", async () => {
    const t = startHost({
      ports: await freeRange(1),
      projectFile: JSON.stringify({ version: "1.0", lan: LAN }),
    });
    try {
      const { port, link } = await t.ask();
      expect(link.startsWith(`http://127.0.0.1:${port}/b/`)).toBe(true);
      const path = new URL(link).pathname + new URL(link).search;
      expect((await request(port, path, { host: `${NAME}:${port}` })).status).toBe(403);
      expect(t.noticed).toEqual([]);
    } finally {
      await t.host.close();
    }
  });

  test("a setting ask-core refused leaves it off", async () => {
    const t = startHost({ ports: await freeRange(1), lan: { address: "0.0.0.0" } });
    try {
      const { port, link } = await t.ask();
      expect(link.startsWith(`http://127.0.0.1:${port}/b/`)).toBe(true);
      expect((await request(port, "/b/x", { host: `0.0.0.0:${port}` })).status).toBe(403);
      expect(t.noticed).toEqual([]);
    } finally {
      await t.host.close();
    }
  });

  test("settings that cannot be read leave it off, and the ask still gets a board", async () => {
    const failure = new Error("no settings");
    const t = startHost({
      ports: await freeRange(1),
      settings: () => Promise.reject(failure),
    });
    try {
      const { port, link } = await t.ask();
      expect(link.startsWith(`http://127.0.0.1:${port}/b/`)).toBe(true);
      expect(t.reported).toEqual([failure]);
    } finally {
      await t.host.close();
    }
  });
});

describe("C3 (LAN half): LAN access on, with the loopback address and a name", () => {
  test("the link names the LAN name; the launch link stays on 127.0.0.1", async () => {
    const t = startHost({
      ports: await freeRange(1),
      lan: LAN,
      tickets: ["Qw8nZ2kLpR5tV7xB3cYh9A"],
    });
    try {
      const { port, link, token, askId } = await t.ask();
      expect(link).toBe(`http://${NAME}:${port}/b/${askId}?t=${token}`);
      const launch = t.host.launch(link);
      expect(launch).toBe(`http://127.0.0.1:${port}/o/Qw8nZ2kLpR5tV7xB3cYh9A`);
      const opened = await request(port, new URL(launch ?? "").pathname);
      expect(opened.status).toBe(BOARD_RESPONSES.launched.status);
      expect(opened.headers.location).toBe(`/b/${askId}?t=${token}`);
    } finally {
      await t.host.close();
    }
  });

  test("launch takes a board link on the address, the name or loopback, and no other host", async () => {
    const t = startHost({ ports: await freeRange(1), lan: LAN });
    try {
      const { port, link, token, askId } = await t.ask();
      const on = (host: string, p = port, t2 = token) => `http://${host}:${p}/b/${askId}?t=${t2}`;
      for (const host of [NAME, "127.0.0.1", "ASKSTAGE.lan"]) {
        expect({ host, launch: t.host.launch(on(host)) }).toEqual({
          host,
          launch: expect.stringMatching(new RegExp(`^http://127\\.0\\.0\\.1:${port}/o/`)),
        });
      }
      for (const link2 of [
        on("other.lan"),
        on("localhost"),
        on("0.0.0.0"),
        on(NAME, port + 1),
        on(NAME, port, "wrong-token-wrong-token"),
        link.replace("http:", "https:"),
        `http://user@${NAME}:${port}/b/${askId}?t=${token}`,
      ]) {
        expect({ link2, launch: t.host.launch(link2) }).toEqual({ link2, launch: undefined });
      }
    } finally {
      await t.host.close();
    }
  });

  test("the board page is served to the name, to loopback and to nothing else, and its policy follows the Host", async () => {
    const t = startHost({ ports: await freeRange(1), lan: LAN });
    try {
      const { port, link } = await t.ask();
      const path = new URL(link).pathname + new URL(link).search;
      const named = await request(port, path, { host: `${NAME}:${port}` });
      expect(named.status).toBe(BOARD_RESPONSES.boardPage.status);
      expect(String(named.headers["content-security-policy"])).toContain(
        `frame-src http://${NAME}:${port}/p/`,
      );
      const loopback = await request(port, path);
      expect(loopback.status).toBe(BOARD_RESPONSES.boardPage.status);
      expect(String(loopback.headers["content-security-policy"])).toContain(
        `frame-src http://127.0.0.1:${port}/p/`,
      );
      for (const host of [`other.lan:${port}`, `127.0.0.2:${port}`, `0.0.0.0:${port}`, "", NAME]) {
        // The bare name has no port: it passes, as a loopback name without one does.
        const answer = await request(port, path, { host });
        expect({ host, status: answer.status }).toEqual({
          host,
          status: host === NAME ? 200 : BOARD_RESPONSES.refused.status,
        });
        if (host !== NAME) expect(answer.body).not.toContain("<script");
      }
    } finally {
      await t.host.close();
    }
  });

  test("a socket needs the Origin of the Host it named, and its first message the token", async () => {
    const t = startHost({ ports: await freeRange(1), lan: LAN, tokens: [PLAIN.token] });
    try {
      const { port, askId, token } = await t.ask(PLAIN.askId);
      const host = `${NAME}:${port}`;
      const own = await openSocket(port, askId, { host });
      own.socket.close();
      // The board's own socket as the browser opens it: on the name, with the name's Origin.
      const board = await connectBoard(port, askId, token, { host });
      board.socket.close();
      for (const origin of [
        null,
        `http://127.0.0.1:${port}`,
        `http://other.lan:${port}`,
        `https://${host}`,
        "null",
      ]) {
        await expect(openSocket(port, askId, { host, origin })).rejects.toThrow("403");
      }
      await expect(openSocket(port, askId, { host: `other.lan:${port}` })).rejects.toThrow("403");
    } finally {
      await t.host.close();
    }
  });

  test("a state change with a foreign or missing Origin is refused on the name", async () => {
    const t = startHost({ ports: await freeRange(1), lan: LAN });
    try {
      const { port, link } = await t.ask();
      const path = new URL(link).pathname + new URL(link).search;
      const host = `${NAME}:${port}`;
      const post = (origin?: string) =>
        request(port, path, {
          method: "POST",
          host,
          ...(origin ? { headers: { Origin: origin } } : {}),
        });
      expect((await post()).status).toBe(403);
      expect((await post("http://127.0.0.1:1")).status).toBe(403);
      expect((await post(`http://${host}`)).status).not.toBe(403);
    } finally {
      await t.host.close();
    }
  });

  test("a page's ticket opens at the name once, and a page ticket's address is relative to the Host", async () => {
    const t = startHost({ ports: await freeRange(1), lan: LAN, tokens: [PLAIN.token] });
    try {
      const { port, askId, token } = await t.ask(PLAIN.askId, pagedAsk());
      const board = await connectBoard(port, askId, token, { host: `${NAME}:${port}` });
      await board.send({ version, type: "ticket", id: 1, file: PAGE_FILE });
      const reply = (await board.next()) as { type: string; path?: string };
      expect(reply.type).toBe("issued");
      const path = reply.path ?? "";
      expect(path.startsWith("/p/")).toBe(true);
      expect((await request(port, path, { host: `other.lan:${port}` })).status).toBe(403);
      expect((await request(port, path, { host: `${NAME}:${port}` })).status).toBe(
        BOARD_RESPONSES.page.status,
      );
      expect((await request(port, path, { host: `${NAME}:${port}` })).status).toBe(
        BOARD_RESPONSES.spentPage.status,
      );
      board.socket.close();
    } finally {
      await t.host.close();
    }
  });

  test("the start writes one line: the address it listens on, unencrypted, no token and no link", async () => {
    const t = startHost({ ports: await freeRange(1), lan: LAN, tokens: [PLAIN.token] });
    try {
      const { port } = await t.ask(PLAIN.askId);
      await t.ask("second-ask");
      expect(t.noticed).toHaveLength(1);
      const [line = ""] = t.noticed;
      expect(line).toContain(`127.0.0.1:${port}`);
      expect(line).toContain(NAME);
      expect(line).toMatch(/unencrypted/);
      expect(line).not.toContain(PLAIN.token);
      expect(line).not.toContain("/b/");
      expect(line).not.toContain("\n");
    } finally {
      await t.host.close();
    }
  });
});

describe("LAN access on with the IPv6 loopback address", () => {
  test.skipIf(!OTHERS.includes("::1"))(
    "the line says the board listens on this machine only",
    async () => {
      const t = startHost({ ports: await freeRange(1), lan: { address: "::1", name: "box.lan" } });
      try {
        const { port } = await t.ask();
        expect(t.noticed).toHaveLength(1);
        expect(t.noticed[0]).toContain(`127.0.0.1:${port} and [::1]:${port}`);
        expect(t.noticed[0]).toContain("this machine only");
        expect(t.noticed[0]).not.toContain("besides");
      } finally {
        await t.host.close();
      }
    },
  );
});

describe("C3 (LAN half): LAN access on, with an address that is not loopback", () => {
  const first = OTHERS[0];
  test.skipIf(first === undefined)(
    "listens on 127.0.0.1 and on the address, on one port, and the link names the address",
    async () => {
      const address = first ?? "";
      // An IPv6 address needs a name, which the link then names.
      const v6 = address.includes(":");
      const t = startHost({
        ports: await freeRange(1),
        lan: v6 ? { address, name: "box.lan" } : { address },
      });
      try {
        const { port, link } = await t.ask();
        expect(link.startsWith(`http://${v6 ? "box.lan" : hostOf(address)}:${port}/b/`)).toBe(true);
        expect(await connects(BOARD_HOST, port)).toBe(true);
        expect(await connects(address, port)).toBe(true);
        for (const other of OTHERS.filter((candidate) => candidate !== address)) {
          expect({ other, connected: await connects(other, port) }).toEqual({
            other,
            connected: false,
          });
        }
        expect(t.noticed[0]).toContain(`${hostOf(address)}:${port}`);
      } finally {
        await t.host.close();
      }
      expect(await connects(address, 1)).toBe(false);
    },
  );

  test.skipIf(first === undefined)(
    "answers on the address with the address as Host, and refuses a name nobody configured there",
    async () => {
      const address = first ?? "";
      const t = startHost({ ports: await freeRange(1), lan: { address } });
      try {
        const { port, link } = await t.ask();
        const path = new URL(link).pathname + new URL(link).search;
        const asked = await new Promise<number>((resolve, reject) => {
          const socket = connect({ host: address, port }, () =>
            socket.write(
              `GET ${path} HTTP/1.1\r\nHost: ${hostOf(address)}:${port}\r\nConnection: close\r\n\r\n`,
            ),
          );
          let text = "";
          socket.on("data", (chunk) => {
            text += chunk;
          });
          socket.on("end", () => resolve(Number(/^HTTP\/1\.1 (\d+)/.exec(text)?.[1])));
          socket.on("error", reject);
        });
        expect(asked).toBe(200);
        expect((await request(port, path, { host: `${NAME}:${port}` })).status).toBe(403);
      } finally {
        await t.host.close();
      }
    },
  );

  test.skipIf(first === undefined)(
    "a port taken on the address only is skipped, and loopback does not keep the first port",
    async () => {
      const address = first ?? "";
      const ports = await freeRange(2);
      const blocker = await holdPort(ports.first, address);
      const t = startHost({ ports, lan: { address } });
      try {
        const { port } = await t.ask();
        expect(port).toBe(ports.last);
        await release(blocker);
        // The first port's loopback listener was released, not left behind.
        expect(await connects(BOARD_HOST, ports.first)).toBe(false);
      } finally {
        await t.host.close();
      }
    },
  );

  test("an address that is not this machine's leaves LAN off: loopback only, and a line says so", async () => {
    // TEST-NET-1: never an address of this machine.
    const t = startHost({ ports: await freeRange(1), lan: { address: "192.0.2.1", name: NAME } });
    try {
      const { port, link } = await t.ask();
      expect(link.startsWith(`http://127.0.0.1:${port}/b/`)).toBe(true);
      const path = new URL(link).pathname + new URL(link).search;
      expect((await request(port, path)).status).toBe(200);
      expect((await request(port, path, { host: `${NAME}:${port}` })).status).toBe(403);
      expect((await request(port, path, { host: `192.0.2.1:${port}` })).status).toBe(403);
      expect(t.noticed).toHaveLength(1);
      expect(t.noticed[0]).toContain("192.0.2.1");
      expect(t.noticed[0]).toMatch(/off/);
      expect(t.noticed[0]).not.toMatch(/unencrypted/);
    } finally {
      await t.host.close();
    }
  });
});

describe("the listener when the LAN address fails", () => {
  const address = OTHERS[0];
  test.skipIf(address === undefined)(
    "a failure other than a taken port throws and leaves no listener behind",
    async () => {
      const range = await freeRange(1);
      let made = 0;
      const make = () => {
        made += 1;
        const server = createServer();
        if (made === 2) {
          // The second server, the LAN one, fails as an unusable interface would.
          server.listen = (() => {
            queueMicrotask(() =>
              server.emit("error", Object.assign(new Error("no"), { code: "EACCES" })),
            );
            return server;
          }) as typeof server.listen;
        }
        return server;
      };
      await expect(listen(make, range, address)).rejects.toMatchObject({ code: "EACCES" });
      expect(made).toBe(2);
      expect(await connects(BOARD_HOST, range.first)).toBe(false);
      // The port is free again for the next attempt.
      const held = await holdPort(range.first);
      await release(held);
    },
  );
});
