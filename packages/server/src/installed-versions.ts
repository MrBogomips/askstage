// Whether a newer AskStage is already on this machine (Issue #229; FR-20, NFR-5). Claude Code keeps
// each downloaded version of a plugin in a folder of its own beside the others
// (`.../plugins/cache/<marketplace>/askstage/<version>/`), and the running bundle is
// `<that folder>/dist/askstage.mjs`. This reads the NAMES of the sibling folders, at each board's connection, and compares
// them with the version that runs. It asks nothing of the network and opens no file.
//
// What it reads is bounded and fails closed: the bundle's own path (never an environment variable
// or an argument, threat model T-16) must be a plugin root named for the running version, laid out
// as the release is (`<root>/dist/<bundle>`); the parent is then listed through one directory handle,
// at most `ENTRIES_MAX` entries, names only; only a real folder named as a plain version counts (a
// file, a link, `latest` or a pre-release is ignored; Node itself `lstat`s an entry only on a file
// system that reports no entry types); a link at the parent's own path is followed;
// more entries than the cap, or any error, is "unknown". Unknown shows no state.

import { type Dir, opendirSync } from "node:fs";
import { basename, dirname, isAbsolute } from "node:path";
import type { PluginUpdate } from "@askstage/contract";
import { compareVersions } from "./core/index.ts";

/** The most entries read from the plugin's parent folder; a longer folder is not an install layout. */
export const ENTRIES_MAX = 256;

// Three numbers, as a release names its folder; a pre-release or a build is not a version to offer.
const PLAIN_VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;

/** The folders' names beside the plugin root, or undefined when they cannot be read within the cap. */
const siblingsOf = (parent: string): readonly string[] | undefined => {
  let folder: Dir | undefined;
  try {
    folder = opendirSync(parent);
    const names: string[] = [];
    for (let seen = 0; ; seen += 1) {
      const entry = folder.readSync();
      if (entry === null) return names;
      if (seen >= ENTRIES_MAX) return undefined;
      if (entry.isDirectory()) names.push(entry.name);
    }
  } catch {
    return undefined;
  } finally {
    try {
      folder?.closeSync();
    } catch {
      // A handle that cannot be closed leaves nothing more to release.
    }
  }
};

/**
 * What the versions beside the plugin root say about the version that runs, given the running
 * bundle's own path (`import.meta.url` of the bundle, made a path by the entry point) and the
 * version it carries. Never throws; undefined is "unknown": the bundle is not in an install layout
 * (a checkout, a test), or the parent folder could not be read within the cap.
 */
export const installedUpdate = (bundlePath: string, running: string): PluginUpdate | undefined => {
  if (!isAbsolute(bundlePath) || !PLAIN_VERSION.test(running)) return undefined;
  const dist = dirname(bundlePath);
  const root = dirname(dist);
  if (basename(dist) !== "dist" || basename(root) !== running) return undefined;
  const names = siblingsOf(dirname(root));
  // The running version's own folder is among them, or this is not the layout it looks like.
  if (names === undefined || !names.includes(running)) return undefined;
  let newest: string | undefined;
  for (const name of names) {
    if (!PLAIN_VERSION.test(name) || compareVersions(name, running) !== 1) continue;
    if (newest === undefined || compareVersions(name, newest) === 1) newest = name;
  }
  return newest === undefined ? { status: "current" } : { status: "newer", version: newest };
};
