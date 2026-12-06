import { describe, expect, test } from "bun:test";
import {
  PROJECT_ROOT_VARIABLE,
  SNAPSHOT_NO_PROJECT_ROOT,
  type SnapshotData,
  SnapshotWriteError,
  type SnapshotWriter,
} from "../../src/core/index.ts";

// The `SnapshotWriter` port and its error: the types only. The command that hands data to the
// writer is `AskCore.snapshot`.

describe("SnapshotWriteError", () => {
  test("without a project root names CLAUDE_PROJECT_DIR and no folder", () => {
    const error = SnapshotWriteError.noProjectRoot();
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: "SnapshotWriteError",
      code: "no-project-root",
      variable: "CLAUDE_PROJECT_DIR",
      folder: undefined,
    });
    expect(SNAPSHOT_NO_PROJECT_ROOT).toBe("no-project-root");
    expect(PROJECT_ROOT_VARIABLE).toBe("CLAUDE_PROJECT_DIR");
    expect(error.message).toContain("CLAUDE_PROJECT_DIR");
  });

  test("in a folder names the folder and the code, and keeps the cause", () => {
    const cause = Object.assign(new Error("permission denied, open '/p/.askstage/x'"), {
      code: "EACCES",
    });
    const error = SnapshotWriteError.inFolder("/p/.askstage/snapshots", "EACCES", { cause });
    expect(error).toMatchObject({
      name: "SnapshotWriteError",
      code: "EACCES",
      folder: "/p/.askstage/snapshots",
      variable: undefined,
    });
    expect(error.message).toBe("no Snapshot written to /p/.askstage/snapshots: EACCES");
    expect(error.cause).toBe(cause);
  });

  test("a folder refused as outside the project has the code outside-project", () => {
    const error = SnapshotWriteError.inFolder("/elsewhere", "outside-project");
    expect(error).toMatchObject({ code: "outside-project", folder: "/elsewhere" });
  });
});

describe("the SnapshotWriter port", () => {
  test("a writer resolves with the file's path, or rejects with a SnapshotWriteError", async () => {
    const paths: string[] = [];
    const writer: SnapshotWriter = {
      write: async (data: SnapshotData) => {
        if (data.epoch === "refused0") throw SnapshotWriteError.noProjectRoot();
        const path = `/p/.askstage/snapshots/${data.epoch}.json`;
        paths.push(path);
        return { path };
      },
    };
    const data = { epoch: "k3x9a1b2" } as SnapshotData;
    expect(await writer.write(data)).toEqual({ path: "/p/.askstage/snapshots/k3x9a1b2.json" });
    const refused = { epoch: "refused0" } as SnapshotData;
    await expect(writer.write(refused)).rejects.toBeInstanceOf(SnapshotWriteError);
    expect(paths).toEqual(["/p/.askstage/snapshots/k3x9a1b2.json"]);
  });
});
