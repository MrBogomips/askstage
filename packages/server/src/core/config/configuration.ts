// ask-core's one reader of the configuration: both files are read the first time a setting is
// needed, once, and the settings in effect are kept for the session; the first accepted ask creates
// the project folders.

import type { Report } from "../ports.ts";
import type { Diagnose } from "../push/ports.ts";
import { foldersFailed } from "./diagnostics.ts";
import { type FileState, fileState } from "./file.ts";
import type { Config, FileRead } from "./ports.ts";
import { mergeSettings, type SettingsInEffect } from "./settings.ts";

const ABSENT = { status: "absent" } as const;
/** A read the adapter could not finish counts as an I/O error. */
const FAILED_READ: FileRead = { kind: "unreadable", code: "EIO" };

export type ConfigurationPorts = {
  readonly config?: Config;
  readonly report: Report;
  readonly diagnose?: Diagnose;
};

export class Configuration {
  readonly #ports: ConfigurationPorts;
  #first: Promise<SettingsInEffect> | undefined;
  #settled: SettingsInEffect | undefined;
  #folders = false;

  constructor(ports: ConfigurationPorts) {
    this.#ports = ports;
  }

  /** The settings in effect, read on the first call; every later call gets the same. */
  inEffect(): Promise<SettingsInEffect> {
    this.#first ??= this.#read().then((settings) => {
      this.#settled = settings;
      for (const line of settings.diagnostics) this.#ports.diagnose?.(line);
      return settings;
    });
    return this.#first;
  }

  /** The settings in effect once the first read has settled, without waiting; else undefined. */
  get settled(): SettingsInEffect | undefined {
    return this.#settled;
  }

  /**
   * Creates the project folders, once, at the first accepted ask, without waiting for them: a
   * failure is said on stderr and never refuses the ask.
   */
  ensureFolders(): void {
    const { config, report } = this.#ports;
    if (config === undefined || this.#folders) return;
    this.#folders = true;
    config.ensureProjectFolders().then((result) => {
      if (result.kind === "failed") this.#say(foldersFailed(result));
    }, report);
  }

  // A line for stderr, through `diagnose`, else as a failure `Report` takes.
  #say(line: string): void {
    const { diagnose, report } = this.#ports;
    if (diagnose === undefined) report(new Error(line));
    else diagnose(line);
  }

  async #read(): Promise<SettingsInEffect> {
    const { config } = this.#ports;
    if (config === undefined) return mergeSettings({ user: ABSENT, project: ABSENT, paths: {} });
    const [user, project] = await Promise.all([
      this.#file(() => config.userFile()),
      this.#file(() => config.projectFile()),
    ]);
    return mergeSettings({ user, project, paths: config.paths });
  }

  async #file(read: () => Promise<FileRead>): Promise<FileState> {
    try {
      return fileState(await read());
    } catch (error) {
      this.#ports.report(error);
      return fileState(FAILED_READ);
    }
  }
}
