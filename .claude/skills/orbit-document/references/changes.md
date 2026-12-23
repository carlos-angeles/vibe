# Change detection

Reusable across design systems. Answers "Has anything changed with X?", "Is the X documentation up to date?", "What changed in Figma?", "I've changed X in Figma. What's affected?", "What are the implications of that change?" and "What needs updating?". Source authority and conflict rules are in [standard.md](standard.md); paths, component resolution and Figma retrieval are in [vibe.md](vibe.md).

**Read-only.** Never edit documentation, stories, components, tokens or Figma here. Offer the update; make it only when asked, through [maintenance.md](maintenance.md).

The script does the comparing. You read sources, judge what matters and report. Run it from the repository root; `<check>` is `node .claude/skills/orbit-document/scripts/orbit-check.mjs`.

## Workflow

Run all of it on every explicit question, even if you checked moments ago. Never answer from conversation history. The exception is a follow-up about a change just reported ("what are the implications?", "tell me more about the hover"): see "Follow-up questions".

1. **Resolve the component** (vibe.md) and read what is `known`. If the name is unknown or ambiguous, ask; do not check a guess.
2. **Capture Figma.** Find the component's page and component set ids (vibe.md, "Retrieving Figma data"; an existing record in the config's `stateDir` lists them under `figma`; if a listed node is gone, search again). Load the `figma-use` skill, then run `scripts/figma-snapshot.js` through `use_figma` with only `PAGE_ID` and `SET_IDS` filled in. Write the returned JSON, exactly as returned, to a new temporary file outside the repository. On a checksum error, capture again; never edit the file to make it pass. If Figma is unreachable, run step 3 without `--figma`.
3. **Compare:** `<check> check --component <Name> --figma <file>`. The first run creates the reference by itself. Read `result` with `unverified`:
   - `no-changes`: every source was found and compared. The only result that supports "nothing changed".
   - `incomplete`: nothing different was seen, but a source was not found or not read. Never report it as unchanged. If code or docs were not found, look for where they moved and tell the requester what could not be checked.
   - `changes` with `complete: false`: report the changes and what was not checked.
   - An error means nothing was checked or recorded. Say that.
   - `newlyTracked`: Orbit now follows more of this component than before. These are not changes; do not mention them unless asked.
   - `documentation: "none..."`: there is no page, so do not call the docs up to date.
4. **Judge each change** that has no `impact` yet, or is `changed-again`. Read the source itself: `<check> diff --component <Name> --key <key>` for files, and the current docs and stories.
   - `docs`: what a designer or engineer reads on the page is now wrong or meaningfully incomplete, an anatomy diagram included.
   - `none`: internal refactor, tests, dependency version with no visible effect, formatting, or a change the page already reflects. Say why.
   - `unsure`: you could not establish the effect. Say what is missing.
   A digest that changed with no readable fact to explain it means "something changed that the summary does not describe". Narrow it with the digest names (which aspect, which variant option), inspect those variants in Figma, and use `unsure` if still unexplained.
5. **Work out the implications** of changes that are `new` or `changed-again`: follow "Changes already made" in [impact.md](impact.md). Skip it when they are all `none` for reasons no user could notice (tests, refactors, formatting). `none` for the docs is not `none` for users: a color can fail contrast on a page that never mentions it.
6. **Check alignment.** On the first run (`reference-created`), compare the current docs and stories with Figma, implementation and tokens. Later, re-read what the changes and open discrepancies touch. Record only discrepancies that would mislead someone, and give each an `owner`, the place it has to be fixed:
   - `docs`: the page or an example is wrong, whatever else is true. Stories count as docs.
   - `design`: Figma is wrong on evidence other than being different from code, such as contradicting itself or a documented decision.
   - `code`: the implementation or a token definition is wrong on evidence other than being different from Figma, such as a bug, a failing requirement or a documented behaviour it breaks.
   - `decision`: design and code differ and nothing else shows which is right, including something only one of them has; sources support more than one answer; or guidance needs a design owner. Describe both sides neutrally.

   An older finding may have `design` or `code` only because the two differ. Treat it as a `decision`, and correct its owner when you next record.

   **If the page has an anatomy diagram**, compare its parts with the shipped component using "Keeping it right" in standard.md: on the first run, and later when a change touches the component's rendering, its Figma properties or layout, or the diagram. Run the anatomy check too (vibe.md, "Validation"). A wrong or missing part, or a misplaced marker, is a `docs` discrepancy naming the part; if the part exists only in Figma, it is a `decision`. A page without a diagram is not out of date for that reason: mention it only if anatomy would clearly help, as an offer.

   **A discrepancy keeps its identity while its core claim holds.** For each open one ask only "is this still true?". If yes, leave it, or `update` its wording. An unrelated change to the same source (a new size in Figma when the finding is about a missing one) is not a reason to close and re-add it. `close` only what the current files disprove, or what the requester says is intentional or not a problem: then add `"intentional": true`, with their words and the date as the evidence. A decision about something not recorded yet goes in `add` with the same two fields. `reopen` a fixed one that is true again, and an intentional one only if its facts changed. `add` only a different problem, with `causedBy` set to the open change that introduced it, if one did. A confirmed problem from step 5 is a discrepancy too; choose its owner as above. If the change behind a `causedBy` was reverted or changed again, ask whether that finding is still true.
7. **Record** steps 4 to 6: `<check> annotate --component <Name> --input <notes.json>`, with
   `{"assess": [{"match": "<key, or prefix ending in *>", "impact": "none", "note": "..."}], "discrepancies": {"add": [{"summary": "...", "sources": "...", "owner": "docs", "causedBy": "<key, optional>"}], "update": [{"id": "D1", "owner": "design"}], "close": [{"id": "D2", "evidence": "...", "intentional": true}], "reopen": ["D3"]}}`. Include only the parts you need. Give an older finding that has no `owner` one through `update`. Put possible risks in the change's `note`, not in discrepancies, so a later conversation knows they were raised. `earlierNote` on a change that moved again is what was said about its previous value; if that was a decision, respect it as far as it still applies.
8. **Report.**

## Follow-up questions

- **Which change:** the one just discussed. In a new conversation, the component named, or the only one with open changes in `stateDir`; if several, ask in one line. Do not ask the requester to describe the change again: the record has its before and after.
- **Go deeper, do not repeat.** `node .claude/skills/orbit-document/scripts/orbit-impact.mjs changed --component <Name>` measures from the record and saves nothing. It refuses if code or docs moved since the last check; then run the whole workflow. It cannot see newer Figma edits: capture again if the requester has kept designing, or if the last check was not in this conversation.
- **"What needs updating?"** Group what is open by who acts: documentation (offer to do it), design, code, and decisions for the requester. Something changed only in Figma has not shipped, so the page stays as it is unless it ships; whether it should is a `decision`.
- **"It's intentional"** is a decision to keep, not an acceptance of the change. Say so in the change's `note`; if it answers a reported problem, `close` that one as intentional. The change stays open until the docs reflect it or they ask to accept it.
- **The requester says they changed something, and there is no earlier record:** the first check cannot tell what is new. Say so, and compare Figma with the shipped code instead, as in the what-if workflow: where they differ is probably their change.
- **They changed something, and nothing was detected:** say so plainly. Possible reasons are an unpublished branch, another file, or something the capture does not see (below).

## Resolving

Open changes stay open across checks. `<check> resolve --component <Name> --keys ...` (or `--all`) accepts them as the new comparison point. Run it only when you have confirmed in the current files that the documentation now reflects the change, or the requester explicitly says to accept or dismiss it. `--all` is only for an explicit "accept everything". Reporting a change, judging it `none`, analysing it or calling it intentional does not resolve it.

## Response

Short, in design terms, outcome first. No keys, hashes, file lists or commands unless asked.

- **Outcome:** for example "Button has changes that affect its docs", "Nothing changed since the last check", or "I couldn't fully check Button".
- **Never say "nothing changed" or "up to date" when `complete` is false.** Say which source was not checked, and what was.
- "Nothing changed" and "up to date" are different claims: open discrepancies or unresolved changes mean the page is not up to date, however quiet the latest check was.
- Keep apart: **new** changes, changes **still open** from earlier, and **existing** discrepancies (there before or apart from any detected change). Mention irrelevant changes in one line at most.
- On the first run, say this is the starting point and earlier changes cannot be detected. Do not call anything "new".
- **Implications come with the change**, not as a separate report: one or two sentences on what it means, then the one thing to act on. Lead with a new problem if there is one. How to word new, existing, fixed and possible is in impact.md. Nothing meaningful to say means no implications sentence.
- Known findings and changes: SKILL.md, "Findings and decisions". "Is it up to date?" makes open `docs` findings relevant, so name them briefly; for "has anything changed?" a count and topic are enough.
- For "What changed in Figma?", answer about Figma only, then note in one line if other sources have open changes.
- State material limits only when they bear on the answer (below).

## Limits to keep in mind

- Figma capture does not see prototyping, annotations, comments, layer names or label text in variants. A part added or removed there shows only as a changed property or layout digest, so read the layers. Variable values are listed per mode only for variables the component binds.
- When a style helper picks token names in a loop, every token it could name is tracked, so a change to one may not affect this component: check before calling it `docs`. Token names put together in component code (Label and Loader colors) are not followed; read them if the question is about those colors.
- Implementation tracking covers the component's own folder and its dependency versions, not the source of components it builds on.
- The reference is local to this machine and checkout, untracked by Git. A fresh clone starts again.
