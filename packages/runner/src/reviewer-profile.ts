/** CLI tool denial for T1.16 read-only reviewer (acc #2 — config layer). */
export const REVIEWER_DISALLOWED_TOOLS = [
  "Bash",
  "Write",
  "Edit",
  "NotebookEdit",
  "WebFetch",
  "WebSearch",
] as const;
