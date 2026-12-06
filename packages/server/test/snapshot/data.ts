// The Snapshot data the snapshot tests write: an answered ask, as ask-core gathers it.

import { SNAPSHOT_DATA_VERSION, type SnapshotData } from "../../src/core/index.ts";

const answer = {
  cursor: "k3x9.1",
  type: "answer",
  questionId: "offer",
  who: "Paola Greco",
  when: "2026-10-31T16:10:00Z",
  value: { choice: "Offer B", note: "Prefer the second: it has the lower fee." },
  summary: "Offer B",
  source: "page",
  page: { file: ".askstage/pages/offers.html", rev: 1 },
} as const;

/**
 * A Snapshot of an ask with one question answered on a page and one plain question still open,
 * owned by a subagent.
 */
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
      agentName: "Offer review",
      questions: [
        { id: "offer", wording: 1, title: "Which offer?" },
        { id: "start", wording: 1, title: "When do we start?", plain: { text: "When?" } },
      ],
      pages: [{ file: ".askstage/pages/offers.html", rev: 1, questions: ["offer"] }],
    },
    status: {
      state: "partly-answered",
      questions: [
        {
          id: "offer",
          status: "answered",
          answer: {
            value: answer.value,
            summary: answer.summary,
            source: "page",
            page: answer.page,
            delivered: true,
          },
        },
        { id: "start", status: "open" },
      ],
      thread: [],
      activity: "",
    },
  },
  asked: { origin: { label: "Subagent Explore", cwd: "/work/offers" }, agentName: "Offer review" },
  log: [answer],
};
