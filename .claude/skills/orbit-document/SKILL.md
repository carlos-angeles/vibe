---
name: orbit-document
description: Documents design-system components (Storybook MDX and stories), checks them for changes and what those changes affect, maintains their docs and predicts the impact of color, token and variant-removal changes, grounded in Figma, code, tests, tokens and docs. Use for what-if questions ("What would happen if I changed the primary button to red?", "What components use the primary color token?", "What would be affected if we removed the XS size?"); for changes already made and freshness ("Has anything changed with Button?", "I've changed the primary button in Figma. What's affected?", "What are the implications of that change?", "What needs updating?", "What's still open on Button?", "Is the Button documentation up to date?"); to document a component or fill gaps ("Document the Button component", "Add an anatomy diagram to Checkbox"); and to update or fix docs ("Update the Button documentation", "Fix the accessibility issues", or "Fix it" after findings were reported). The requester does not need to supply paths, Figma links or commands.
---

# Orbit: document a component, check it for changes, maintain it, predict impact

Four kinds of request:
- **Change or freshness questions** (what changed, is it up to date, what does a change already made affect, what needs updating): follow [references/changes.md](references/changes.md), not the workflow below. It edits nothing. "What needs updating?" is a question; "Update it" is a request.
- **Update or fix requests** for existing documentation, including follow-ups such as "fix it": follow [references/maintenance.md](references/maintenance.md).
- **What-if and impact questions** about a color, a token or removing a variant (what would happen if, what would be affected): follow [references/impact.md](references/impact.md). It changes nothing, including comparison records.
- **Documentation requests** (document it, fill the gaps, add anatomy, no page yet): follow the workflow below.

Rules live in one place each:
- Content, authority and editorial rules: [references/standard.md](references/standard.md)
- Vibe paths, Figma file layout, Storybook blocks, validation: [references/vibe.md](references/vibe.md)

The requester is usually a designer. They name a component; you do the rest. Never ask them for paths, URLs, commands or file names, except the one-time Figma link in step 1 if the local config is missing.

## Findings and decisions

Each component has one local record of what Orbit has found and what the requester has decided. All four workflows share it, in this conversation and later ones. `find` (vibe.md, "Resolving a component") returns it as `known`: `openDiscrepancies`, `closedDiscrepancies` (`intentional` marks the requester's decisions; older ones say so only in their `evidence`) and `openChanges` with their notes. `null` means nothing is recorded yet.

- **Use it before judging.** A match with something known is that finding, not a new one. It was true when recorded: confirm it in the sources before you act on it or an answer rests on it.
- **Keep what you find.** Record a finding that would mislead someone, or a decision that needs an owner, when you find it (changes.md, steps 6 and 7), whether or not you fix it or mention it. No approval and no announcement. Leave out trivia. What-if questions are the exception: they record nothing.
- **Tell each finding once.** Explain it when it is new. After that, bring it up only if it bears on this request, its facts changed, or the requester asks. Otherwise leave it out of a reply about something else. In a reply about the component's state (changed, up to date, what needs updating), one short clause keeps it visible: "two earlier accessibility findings are still open". Never ask the requester to acknowledge or dismiss findings.
- **Respect decisions.** Do not raise, fix or argue with something marked intentional unless its facts changed. Then say what was decided and what is different now.
- **A decision can come in any conversation** ("that's intentional", "leave it"). Record it then, in the requester's words; it needs no check first. Only a clear statement counts, never silence, a change of subject or your own inference.
- **"What's still open?", "What did you find before?"** Answer from `known`, with the date it was last checked, grouped by who acts. No new check is needed; offer one if the date is old. With no component named, read the records in the config's `stateDir` and summarize per component.
- **When design and code disagree, neither is the default.** Say what each has, what it means for users, and what would settle it. Recommend a side only with evidence beyond the mismatch itself (standard.md, "Comparing sources").

## Boundaries

- **May change:** the requested component's documentation (MDX), its stories and their helper file. Orbit's own local record is kept up to date as well.
- **Must not change:** component implementation, source JSDoc, design tokens, Figma (all Figma calls are read-only), unrelated docs, shared infrastructure (blocks including Anatomy, description map, Storybook config, other skills, Cursor rules).
- **Never** commit, push, publish, merge or open a pull request. Never revert, restore, stash or discard working-tree changes (no `git checkout`, `restore`, `stash` or `reset` on documentation or stories); edit in place.
- Do not do maintenance sweeps across components. Handle one component per request. The only visual to generate is the anatomy diagram.

## Workflow

1. **Load configuration.** Follow "Local configuration" in vibe.md. If the Figma file key is missing, ask once for the Figma library link, save it as described there, and continue. If Figma is unreachable, continue from code and say so in the result.
2. **Resolve the component.** Follow "Resolving a component" in vibe.md, and read `known`. Accept spacing, casing and plural variations when exactly one component matches. If several match or none do, ask a one-line question.
3. **Gather evidence, targeted.** Read only what the documentation needs:
   - *Implementation:* the component's public interface (including inherited properties), its implementation, tests, and how stories use it.
   - *Existing docs and stories:* whatever exists for the component in the working tree. There may be none. Run `git diff HEAD` on the component's documentation folder to see which parts are uncommitted. They are recent intentional work, not drift to correct (standard.md, "Existing documentation").
   - *Tokens:* only the ones the component's styles reference, resolved to values and traced to their definition.
   - *Figma (read-only):* find the component by page name first and expand only if needed (vibe.md). Read just the variants and properties required for what you will document, for example the default variant for specifications, plus the specific variants needed to establish a state, size or token binding. Never extract a whole large component set, never use `get_context_for_code_connect`, never edit anything.
4. **Reconcile sources.** Apply "Source authority" and "Comparing sources" in standard.md. Keep a short private list of: facts to document, consequential conflicts, and guidance that would be a new design decision. Match them with `known`: open `docs` findings are gaps to fix here, within what was asked.
5. **Decide what is needed.** Compare existing docs with the standard, including whether anatomy earns its place (standard.md, "Anatomy"). If the request is only for anatomy, touch nothing else.
   - Existing page adequate: change nothing and say so. A repeat request with unchanged sources must also change nothing.
   - Existing page with gaps or demonstrably wrong content: make targeted edits only (standard.md, "Existing documentation").
   - No documentation yet (including a public component that has never been documented): write new documentation in the designer-first order, mapped to MDX in vibe.md.
6. **Write.** Edit MDX and, only if a supported capability has no demonstrating example, a story. Reuse existing blocks, decorators and stories. Do not hand-write what the generated props table already shows, and do not enumerate every option: document what helps someone decide or implement.
7. **Validate** proportionately (vibe.md, "Validation"). Review your own diff against the page as you found it at the start: every removed or reworded line of approved guidance needs a reason that standard.md allows. Separate what a command or check confirmed from what you observed. If a check could not run, say it was not verified. Then update the record, even if you edited nothing: record new findings from step 4 with `annotate` (changes.md, step 7), which works without an earlier check. If you edited the docs, finish with "Settle" in maintenance.md.
8. **Respond** as below.

## Response to the requester

Write a short message a designer can act on.
- **Lead with the outcome** ("Checkbox documentation is updated", or "Tooltip documentation was already complete; no changes").
- **Summarize meaningful changes** in a few plain sentences, in design terms: what was added, corrected or preserved.
- **Surface only consequential decisions** that need a human, each with your recommendation: a Figma/code conflict that changes what someone would do (as a question to settle, not a side to correct), guidance that needs a design owner, a link that could not be added, an intended change you held back because it would overwrite existing edits. Leave out minor discrepancies.
- **Do not repeat** what was already known, in this conversation or an earlier one, except as "Findings and decisions" allows.
- **Say what was and wasn't rechecked** when it matters, for example "Accessibility claims confirmed in the browser; Figma was not rechecked because nothing changed." Do not imply verification you did not do.
- Give the local Storybook link when Storybook is available.
- Omit routine Git status, file lists, logs, validation matrices and process narration. Give technical details when asked.
