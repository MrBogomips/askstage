import { describe, expect, test } from "bun:test";
import { BoardSetupError } from "../../src/core/index.ts";

describe("BoardSetupError", () => {
  test("is an error with a code for diagnostics, and keeps its cause", () => {
    const cause = new Error("EADDRINUSE");
    const error = new BoardSetupError("no-free-port", "no free port in 47300-47399", { cause });
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: "BoardSetupError",
      code: "no-free-port",
      message: "no free port in 47300-47399",
    });
    expect(error.cause).toBe(cause);
  });

  test("a subclass can name itself and stays one", () => {
    class PageMissing extends BoardSetupError {
      override readonly name = "PageMissing";
    }
    const error = new PageMissing("page-missing", "the board page is not built");
    expect(error).toBeInstanceOf(BoardSetupError);
    expect(error.name).toBe("PageMissing");
  });
});
