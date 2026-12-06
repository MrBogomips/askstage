// Fakes for the configuration port: each file given as its text, an object written as JSON, a
// `FileRead` as it is, or nothing for an absent file; `calls` records each method called.

import {
  AskCore,
  type Config,
  type CoreEvent,
  type FileRead,
  type FolderResult,
} from "../../src/core/index.ts";
import { type Calls, type FakeOptions, fakePorts } from "./fakes.ts";

export type FakeFile = string | Readonly<Record<string, unknown>> | FileRead | undefined;

export type FakeConfigOptions = {
  readonly user?: FakeFile;
  readonly project?: FakeFile;
  readonly paths?: Config["paths"];
  readonly folders?: FolderResult;
};

export const USER_PATH = "~/.config/askstage/config.json";
export const PROJECT_PATH = ".askstage/config.json";

const isRead = (file: FakeFile): file is FileRead =>
  typeof file === "object" &&
  file !== null &&
  "kind" in file &&
  (file.kind === "absent" || file.kind === "read" || file.kind === "unreadable");

const readOf = (file: FakeFile): FileRead => {
  if (file === undefined) return { kind: "absent" };
  if (isRead(file)) return file;
  return { kind: "read", text: typeof file === "string" ? file : JSON.stringify(file) };
};

export const fakeConfig = (options: FakeConfigOptions = {}) => {
  const calls: Calls = [];
  const diagnosed: string[] = [];
  const config: Config = {
    userFile: async () => {
      calls.push("user");
      return readOf(options.user);
    },
    projectFile: async () => {
      calls.push("project");
      return readOf(options.project);
    },
    ensureProjectFolders: async () => {
      calls.push("folders");
      return options.folders ?? { kind: "ready", created: [] };
    },
    paths: options.paths ?? { user: USER_PATH, project: PROJECT_PATH },
  };
  return {
    config,
    calls,
    diagnosed,
    diagnose: (text: string) => {
      diagnosed.push(text);
    },
  };
};

/** ask-core with the basic fake ports and the configuration port (and its diagnostics) given. */
export const configCoreWith = (
  fakes: ReturnType<typeof fakeConfig> | undefined,
  options: FakeOptions & { readonly config?: Config; readonly diagnose?: false } = {},
) => {
  const base = fakePorts(options);
  const config = options.config ?? fakes?.config;
  const core = new AskCore({
    ...base.ports,
    ...(config === undefined ? {} : { config }),
    ...(fakes === undefined || options.diagnose === false ? {} : { diagnose: fakes.diagnose }),
  });
  const heard: CoreEvent[] = [];
  core.subscribe((event) => heard.push(event));
  return { core, heard, ...base };
};
