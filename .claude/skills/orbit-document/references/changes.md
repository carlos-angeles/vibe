# Change detection

Reusable across design systems. Answers "Has anything changed with X?", "Is the X documentation up to date?" and "What changed in Figma?". Source authority and conflict rules are in [standard.md](standard.md); paths, component resolution and Figma retrieval are in [vibe.md](vibe.md).

**Read-only.** Never edit documentation, stories, components, tokens or Figma here. Offer the update; make it only when asked, through [maintenance.md](maintenance.md).

The script does the comparing. You read sources, judge what matters and report. Run it from the repository root; `<check>` is `node .claude/skills/orbit-document/scripts/orbit-check.mjs`.

## Workflow

Run all of it on every explicit question, even if you checked moments ago. Never answer from conversation history.

1. **Resolve the component** (vibe.md) and use its exported name.
2. **Capture Figma.** Find the component's page and component set ids (vibe.md, "Retrieving Figma data"; an existing record in the config's `stateDir` lists them under `figma`; if a listed node is gone, search again). Load the `figma-use` skill, then run `scripts/figma-snapshot.js` through `use_figma` with only `PAGE_ID` and `SET_IDS` filled in. Write the returned JSON, exactly as returned, to a new temporary file outside the repository. On a checksum error, capture again; never edit the file to make it pass. If Figma is unreachable, run step 3 without `--figma`.
3. **Compare:** `<check> check --component <Name> --figma <file>`. The first run creates the reference by itself.
4. **Judge each change** that has no `impact` yet, or is `changed-again`. Read the source itself: `<check> diff --component <Name> --key <key>` for files, and the current docs and stories.
   - `docs`: what a designer or engineer reads on the page is now wrong or meaningfully incomplete.
   - `none`: internal refactor, tests, dependency version with no visible effect, formatting, or a change the page already reflects. Say why.
   - `unsure`: you could not establish the effect. Say what is missing.
   A digest that changed with no readable fact to explain it means "something changed that the summary does not describe". Narrow it with the digest names (which aspect, which variant option), inspect those variants in Figma, and use `unsure` if still unexplained.
5. **Check alignment.** On the first run (`reference-created`), compare the current docs and stories with Figma, implementation and tokens. Later, re-read what the changes and open discrepancies touch. Record only discrepancies that would mislead someone, and give each an `owner`, the place it has to be fixed:
   - `docs`: the page or an example is wrong, whatever else is true. Stories count as docs.
   - `design`: Figma is missing something or differs from what shipped, and the page is right.
   - `code`: the implementation or a token definition looks wrong, or lacks something Figma has.
   - `decision`: sources support more than one answer, or guidance needs a design owner.

   **A discrepancy keeps its identity while its core claim holds.** For each open one ask only "is this still true?". If yes, leave it, or `update` its wording. An unrelated change to the same source (a new size in Figma when the finding is about a missing one) is not a reason to close and re-add it. `close` only what the current files disprove, or what the requester says is intentional or not a problem, with that as the evidence. Do not raise a dismissed one again unless its facts change. If a closed one is true again, `reopen` it. `add` only a different problem, with `causedBy` set to the open change that introduced it, if one did.
6. **Record** steps 4 and 5: `<check> annotate --component <Name> --input <notes.json>`, with
   `{"assess": [{"match": "<key, or prefix ending in *>", "impact": "none", "note": "..."}], "discrepancies": {"add": [{"summary": "...", "sources": "...", "owner": "docs", "causedBy": "<key, optional>"}], "update": [{"id": "D1", "owner": "design"}], "close": [{"id": "D2", "evidence": "..."}], "reopen": ["D3"]}}`. Include only the parts you need. Give an older finding that has no `owner` one through `update`.
7. **Report.**

## Resolving

Open changes stay open across checks. `<check> resolve --component <Name> --keys ...` (or `--all`) accepts them as the new comparison point. Run it only when you have confirmed in the current files that the documentation now reflects the change, or the requester explicitly says to accept or dismiss it. `--all` is only for an explicit "accept everything". Reporting a change, or judging it `none`, does not resolve it.

## Response

Short, in design terms, outcome first. No keys, hashes, file lists or commands unless asked.

- **Outcome:** for example "Button has changes that affect its docs", "Nothing changed since the last check", or "I couldn't fully check Button".
- **Never say "nothing changed" or "up to date" when `complete` is false.** Say which source was not checked, and what was.
- "Nothing changed" and "up to date" are different claims: open discrepancies or unresolved changes mean the page is not up to date, however quiet the latest check was.
- Keep apart: **new** changes, changes **still open** from earlier, and **existing** discrepancies (there before or apart from any detected change). Mention irrelevant changes in one line at most.
- On the first run, say this is the starting point and earlier changes cannot be detected. Do not call anything "new".
- Raise an already reported open item in a brief line, not in full again.
- For "What changed in Figma?", answer about Figma only, then note in one line if other sources have open changes.
- State material limits only when they bear on the answer (below).

## Limits to keep in mind

- Figma capture does not see prototyping, annotations, comments, layer names or label text in variants. Variable values are listed per mode only for variables the component binds.
- Implementation tracking covers the component's own folder and its dependency versions, not the source of components it builds on.
- The reference is local to this machine and checkout, untracked by Git. A fresh clone starts again.
