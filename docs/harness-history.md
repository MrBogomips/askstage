# Agent harness: change history

Why the project agents, their skills and the instruction files are shaped as they are, one row per change. The current rules are in `AGENTS.md`; each row's pull request holds the detail.

| Date | Change | Target | Reason |
|---|---|---|---|
| 2026-12-06 | Initial harness: `AGENTS.md` with its `CLAUDE.md` link; three agents (implementer on sonnet at medium, reviewer on opus at medium, security reviewer on opus at high, read-only, triggered by the paths of `docs/threat-model.md`); two skills (`askstage-delivery`, `askstage-issues`); three lanes (small, design, docs); Issue templates with the shell's feedback format; one CI job and a tag-driven release | `AGENTS.md`, `.claude/`, `.github/` | Lessons from AskBoard's harness: no status or per-change records in the always-loaded file, so parallel changes never conflict on it; no spec-driven framework (its artifacts outweighed the code), one Issue and one pull request instead; one review per pull request with one fix round; few agents with model and effort fixed in their definitions; the always-loaded file kept short, procedures in skills loaded on demand. |
| 2026-12-06 | The Local by default invariant names the single-use credentials; important pull requests get a code review at low then medium effort and a last review by a separate agent on `fable` at medium effort | `AGENTS.md`, `drafts/plan-1.0.0.md` | The frozen page contract opens a page's document and the launch link without the board token (threat model, T-15); the PO's review rule of 2026-12-06. |
