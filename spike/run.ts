// Runs every claim in Chromium and writes RESULTS.md. Exits non-zero when a claim fails.
//   bun install && bun run.ts [A|B|C|D|E ...]

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { authorityClaims } from "./run/authority.ts";
import { deliveryClaims } from "./run/delivery.ts";
import { type World, CONTROL, startWorld, stopWorld } from "./run/harness.ts";
import { lanClaims } from "./run/lan.ts";
import { outboundClaims } from "./run/outbound.ts";
import { toolClaims } from "./run/tools.ts";

const GROUPS: Record<string, { title: string; run: (world: World) => Promise<void> }> = {
  A: { title: "Delivery (question 1)", run: deliveryClaims },
  B: { title: "Sending data out (question 2)", run: outboundClaims },
  C: { title: "Plain HTTP on a LAN (question 3)", run: lanClaims },
  D: { title: "Authority of a page (question 4)", run: authorityClaims },
  E: { title: "Tools (questions 5 and 6)", run: toolClaims },
};

const LEGEND = [
  "- **holds**: the claim was asserted and held.",
  "- **leak**: the claim list expected data to get out, and it did; the contract and the threat model say so.",
  "- **recorded**: a behaviour that was measured rather than required; the notes say what was seen.",
  "- **FAILED**: an assertion did not hold.",
];

function report(world: World, wanted: string[]): string {
  const lines = [
    "# Spike results",
    "",
    `Written by \`bun run.ts\`. Browser: Chromium ${world.browser.version()} (headless), driven by Playwright. Do not edit by hand.`,
    "",
    ...LEGEND,
  ];
  for (const key of wanted) {
    lines.push("", `## ${key}. ${GROUPS[key]?.title}`, "");
    for (const result of world.results.filter((candidate) => candidate.id.startsWith(key))) {
      lines.push(`### ${result.id} · ${result.verdict} · ${result.title}`, "", ...result.notes.map((line) => `- ${line}`), "");
    }
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

const wanted = process.argv.slice(2).length > 0 ? process.argv.slice(2) : Object.keys(GROUPS);
const world = await startWorld();
world.sink.serve("probe", readFileSync(join(import.meta.dir, "pages", "probe.html"), "utf8"));
process.stdout.write(`Chromium ${world.browser.version()} · shell ${world.origin} · control ${CONTROL}\n`);
try {
  for (const key of wanted) await GROUPS[key]?.run(world);
} finally {
  await stopWorld(world);
}
const failed = world.results.filter((result) => result.verdict === "FAILED");
if (wanted.length === Object.keys(GROUPS).length) writeFileSync(join(import.meta.dir, "RESULTS.md"), report(world, wanted));
process.stdout.write(`\n${world.results.length} claims, ${failed.length} failed\n`);
process.exit(failed.length > 0 ? 1 : 0);
