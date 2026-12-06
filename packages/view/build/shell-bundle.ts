import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
export function shellScript(): string {
  const entry = fileURLToPath(new URL("../src/shell/index.ts", import.meta.url));
  return execFileSync(process.execPath, ["build", entry, "--target=browser", "--minify"], { encoding: "utf8" });
}
