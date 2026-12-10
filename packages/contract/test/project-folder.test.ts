import { describe, expect, test } from "bun:test";
import {
  ASKSTAGE_FOLDER,
  ASKSTAGE_GITIGNORE,
  ASKSTAGE_SUBFOLDERS,
  CONFIGURATION_DEFAULTS,
  MEDIA_FOLDER,
  SERVER_INSTRUCTIONS,
  SNAPSHOT_FOLDER,
} from "../src/index.ts";

// The `.askstage/` folder under the session project root.

describe("the .askstage folder", () => {
  test("is .askstage, with the subfolders created at the first ask", () => {
    expect(ASKSTAGE_FOLDER).toBe(".askstage");
    expect(ASKSTAGE_SUBFOLDERS).toEqual(["snapshots", "media"]);
  });

  test("its .gitignore names each subfolder", () => {
    expect(ASKSTAGE_GITIGNORE).toEqual(["snapshots/", "media/"]);
  });

  test("ignores every subfolder it creates", () => {
    for (const folder of ASKSTAGE_SUBFOLDERS) expect(ASKSTAGE_GITIGNORE).toContain(`${folder}/`);
  });

  test("the default snapshot folder is its snapshots subfolder, and the configuration's default", () => {
    expect(SNAPSHOT_FOLDER).toBe(".askstage/snapshots");
    expect(SNAPSHOT_FOLDER).toBe(`${ASKSTAGE_FOLDER}/${ASKSTAGE_SUBFOLDERS[0]}`);
    expect(CONFIGURATION_DEFAULTS.snapshotFolder).toBe(SNAPSHOT_FOLDER);
  });

  test("the session pictures go to its media subfolder", () => {
    expect(MEDIA_FOLDER).toBe(".askstage/media");
    expect(MEDIA_FOLDER).toBe(`${ASKSTAGE_FOLDER}/${ASKSTAGE_SUBFOLDERS[1]}`);
  });

  test("the server instructions use the tools only once the user has started the skill (#171)", () => {
    expect(SERVER_INSTRUCTIONS).toContain(
      "when the user has started the `askstage` skill (`/askstage`)",
    );
    expect(SERVER_INSTRUCTIONS).not.toContain("Load the `askstage` skill");
    expect(SERVER_INSTRUCTIONS).toContain(
      "unless an asking rule of the user sends a question here",
    );
  });

  test("the server instructions name the tools the agent works with", () => {
    for (const tool of ["ask", "update", "collect", "fetch"]) {
      expect(SERVER_INSTRUCTIONS).toContain(`\`${tool}\``);
    }
  });
});
