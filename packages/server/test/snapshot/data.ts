// The Snapshot data the snapshot tests write: an answered ask, as ask-core gathers it.

import { SNAPSHOT_DATA_VERSION, type SnapshotData } from "../../src/core/index.ts";

const answer = {
  cursor: "k3x9.1",
  type: "answer",
  itemId: "offer",
  rev: 1,
  who: "Paola Greco",
  when: "2026-10-31T16:10:00Z",
  value: { choice: "Offer B", note: "Prefer the second: it has the lower fee." },
  summary: "Offer B",
} as const;

/** A Snapshot of an ask with one answered item and one postponed one, owned by a subagent. */
export const snapshotData: SnapshotData = {
  version: SNAPSHOT_DATA_VERSION,
  epoch: "k3x9",
  takenAt: "2026-10-31T16:12:05Z",
  ask: {
    askId: "offer-k3x9",
    state: "partly-answered",
    document: {
      askId: "offer-k3x9",
      title: "Which offer?",
      items: [
        { rev: 1, content: { id: "offer", text: "Which offer?", options: ["Offer A", "Offer B"] } },
        { rev: 1, content: { id: "start", text: "When do we start?" } },
      ],
    },
    items: [
      { itemId: "offer", rev: 1, state: "answered", answer, delivered: true },
      { itemId: "start", rev: 1, state: "open" },
    ],
  },
  asked: { origin: { label: "Subagent Explore", cwd: "/work/offers" }, agentName: "Offer review" },
  log: [answer],
};
