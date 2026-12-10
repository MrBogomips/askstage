// The limits and hosts of the page contract (docs/page-contract.md, version 1) that the example
// checker holds pages to: section 3 for the ask, section 4 for the file, section 5.2 for values.

export const LIMITS = {
  pageBytes: 2 * 1024 * 1024,
  fileChars: 255,
  idChars: 64,
  titleChars: 200,
  topicChars: 80,
  agentNameChars: 80,
  questions: 100,
  pages: 50,
  questionChars: 12_000,
  plainTextChars: 4_000,
  options: 20,
  optionLabelChars: 200,
  valueChars: 12_000,
  valueDepth: 32,
  summaryChars: 200,
  askLinks: 20,
  questionLinks: 10,
  linkNameChars: 120,
  linkUrlChars: 2_000,
  linkFileChars: 512,
} as const;

export const CDN_HOSTS = ["cdnjs.cloudflare.com", "cdn.jsdelivr.net", "unpkg.com"] as const;
