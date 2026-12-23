# Impact analysis

Reusable across design systems. Answers "What would happen if I changed the primary button to red?", "What if this label were #A0A0A0?" "What would be affected if I changed the primary color token?" and "What would happen if we removed the tertiary Button?". Covers color changes, token changes and removing a variant (one value of a component's property) before they are made, and the consequences of any change that [changes.md](changes.md) detected. Source authority is in [standard.md](standard.md); paths, component resolution, themes and token meanings are in [vibe.md](vibe.md).

**Nothing changes.** Never edit design, code, documentation or comparison records here, and never run `orbit-check.mjs check`, `annotate` or `resolve` for a what-if question: they write to the record. A question about impact is not a request to make the change. For a change already made, start in changes.md; it does the checking and recording and sends you to "Changes already made".

Not covered as a what-if: removing a whole property or component, and renaming. Say so briefly, and answer the part that is covered, if there is one.

The script measures; you judge meaning and write the answer. Run from the repository root; `<impact>` is `node .claude/skills/orbit-document/scripts/orbit-impact.mjs`. Resolve the name first (vibe.md). `usage` and `variant` need one component, so for a group such as Tabs name the part. An error is not "no impact".

**What is already known.** `find` returns earlier findings and decisions as `known`; read them before measuring. For a token, also run `find` for the few components you will name. Use one when it bears on the answer ("Figma already uses a different red here, which is still undecided"), and leave the rest out. A problem that is already recorded is existing, not caused by the proposal. If the proposal goes against an intentional decision, say so once. Mention something new you come across only if it bears on the answer, and do not record it; if this conversation later turns to checking or documenting the component, record it then.

## Workflow: a color or token change

For removing a variant, use the next section instead.

1. **Pin down the change.**
   - *What:* the component, element and variant. "This label" means the one in the conversation; if none, ask.
   - *How:* changing one component's color, or the shared token it uses? These have very different reach. "The primary button" means the component; "the primary color" or a token name means the token. Mention the other route in a line only if the requester could easily mean it, or it reaches further than they may expect.
   - *Value:* never treat a color word as an exact value. With no shade given, do not stop to ask if a useful answer exists: test the design system's own token for that color if there is one, plus one clearly labelled illustrative shade, say that the result depends on the shade, and invite an exact value. Ask first only when neither is meaningful. A question about reach alone needs no value.
   - *Themes:* assume all, unless told otherwise. If a theme defines the token separately, say that each needs its own decision.
2. **Read how it is colored now.** `<impact> styles --component <Name> [--match <selector text>]` lists every color declaration with all its states. Resolve overlaps by specificity and order. Check the component file too: some colors are set in code. Take the text size from the styles.
3. **Measure.** Pipe JSON to `<impact> contrast` (format in the script): one pair per state that matters, normally regular and hover or active, plus disabled only if asked.
   - For a component change use `proposed` on the pairs; for a token change use `tokens`. The script then also tests the configured token pairs. Add pairs for affected components those do not cover.
   - If the background depends on where the component is placed, leave it out. Results are then per theme surface, and only hold for those.
   - Layer see-through colors with a background list, bottom first.
   - Which states would *not* follow the change? A new default with the old hover is a finding.
   - Test any alternative before you recommend it.
4. **Trace the reach.** For a token, `<impact> token --token <name>`. For a component change, `<impact> usage --component <Name> --where prop=value,...`; it follows components that pass the variant on. In the token trace, answer from `whenItShows`, per theme, not from the list of users: **using a token is not the same as visibly changing.**
   - `inDefaultLook`: part of how the component first appears with default props. Expect it to change, wherever that part is shown and nothing overrides it. A name in brackets is a part that may be optional.
   - `onlyInSomeStatesOrVariants`: changes only when hovered, focused, selected, or in a non-default variant.
   - `unclear`: read the component before saying which.
5. **Judge meaning, usability and consistency** from this system's evidence: documented token purposes, existing variants, the component's guidance and its Figma description. `tokensWithTheSameValue` shows when a proposal duplicates an existing meaning. Color conventions ("red means danger") are not evidence by themselves. If this system gives red that meaning, cite that; if it does not, say nothing or call it a general convention.
6. **Check the docs.** Read the component's page, or the pages the token trace lists. Name only statements that would become wrong or need a design decision.
7. **Figma, only if it changes the answer**, for example to see whether the design uses the same token. Read-only, as in vibe.md. A dated capture in the component's comparison record may be read, never updated; give its date.

## Workflow: removing a variant

1. **Pin down the value.** Map the request to one property value ("tertiary Button" is a kind, "XS" a size). Other components may have a value of the same name; assume the one named or in the conversation, else ask in one line.
2. **Simulate it.** `<impact> variant --component <Name> --prop <prop> --value <value>` removes the value from the types in memory, type-checks the repository and traces where it is rendered. No file changes. Read:
   - `publicApi`: components and types that stop accepting the value, so a breaking change for their users too. `usedAsDefaultBy` matters most: those components need a new default, and everything relying on it follows. `keepTheirOwnValueOfTheSameName` is not affected; say so if it could be confused.
   - `stopsTypeChecking`: code, examples and tests that must be edited first.
   - `rendered.confirmed`: renders this variant whenever that part is shown; `shownOnlyWhen` gives the condition as written in code. `possible`: by default unless the caller changes it, or only if asked; keep those two apart. `passesOn`: its own users choose, so it is exposed, not affected.
   - `usesTheTypesDoNotCatch`, if present: would fail silently. Read each.
3. **See what is lost.** `<impact> styles --component <Name> --match <selector text> --all yes` for the variant and its nearest remaining neighbours: size, padding, text, border, background. Code without type checking gets no error, only a button missing those styles.
4. **Check the design side.** Whether the variant exists in Figma, its description, and what separates it from its neighbours. Read-only, as in vibe.md; a dated capture in the comparison record is enough if you give its date. Say when a value exists only in code or only in Figma. Without a Figma read, instances in design files are unknown.
5. **Check guidance and examples.** Read each page in `guidanceMentions` and judge: advice that depends on the variant needs a new design decision; a table row or example is only an edit. A page can depend on it through a component default without naming it.
6. **Look for a replacement, from evidence only.** For each remaining value ask: does the documented purpose match, does existing guidance allow it in the same place, and what visibly changes? Name the closest value *and* what it does not do. If guidance forbids it, or it changes hierarchy, density or meaning, say **there is no equivalent** and state the decision a designer has to make. Never fill the gap with a new variant or an invented rule. For sizes, a pointer target below 24 by 24 px needs enough spacing around it (WCAG 2.2, 2.5.8).
7. **Recommend** keep, deprecate first, or remove, with the reason. Removing a public value is a breaking change even if nothing in the repository uses it: products may. Use the repository's own release and migration conventions (vibe.md). A mechanical replacement is safe to suggest only when step 6 found a true equivalent.

## Changes already made

Reached from changes.md, after the check. Same measurements and judgment as above, but from the reference to what is there now, instead of from today to a proposal.

1. **Measure.** `<impact> changed --component <Name>` covers every open change at once and leaves out what it has nothing on:
   - `figma`: what was restyled; `followTheDefault` and `keptTheirOwn` when the default variant changed (a new default beside an old hover or active state is a finding; an unrelated color keeping its own is not); contrast in Figma's own colors; whether each changed variable moved towards the shipped token or away from it.
   - `codeTokens`: contrast of the configured token pairs. For a component's own pairs, use `contrast --since <Name>`.
   - `publicApi`: what users can no longer pass, new requirements, new defaults, and what stops type-checking. `componentsThatDoNotSetIt` follow a new default unless they override it themselves. Read `typeWrittenDifferently` before calling it a change.
2. **Go further only where the change calls for it**, with the steps above:

   | What changed | Then |
   |---|---|
   | A color in Figma | Meaning and consistency (color workflow, step 5). Reach in code is what *would* follow if engineering adopts it: `usage` for a component, `token` for a variable |
   | A token in code | `token`, answering from `whenItShows` |
   | A color rule in a component's styles | `contrast` with the old colors as the pair and the new ones as `proposed` |
   | A variant gone from Figma but still in code | The removal workflow: nothing is broken yet |
   | A variant or property gone from code | `publicApi` has the breakage; then steps 4 to 7 of the removal workflow. `stopsTypeChecking` empty means this repository was updated, not that products were |
   | A size, padding or text style | Target size and density, and whether neighbouring sizes still step evenly |
   | Behaviour or accessibility code | Read the diff and the tests: keyboard, focus, name and role |
   | Tests, refactors, formatting, a dependency version | Nothing, unless the diff shows an effect |

3. **Sort each consequence** before writing:

   | It is | When |
   |---|---|
   | **New problem** | It held before and fails now (`new-issue`, new breakage, a finding this change caused) |
   | **Made worse** | It already failed and is now worse. Never call it new |
   | **Existing** | It was already there, or already in the record, and this change did not touch it. Leave it out, or one line if it bears on the decision |
   | **Improved or resolved** | `fixes-existing-issue`, `now matches code`, or an open discrepancy the change disproves. Say so. Matching is not better in itself: call it "now consistent" unless the old value was wrong |

   Then confirmed or possible, by the table below. A Figma change is confirmed *in the design*; for the product it is only what would happen once built. Say which.
4. **Respect decisions already made.** Do not raise a closed discrepancy again unless its facts changed, and do not argue with a change noted as intentional; mention a new measured problem once.

## What counts as what

| Say it as | When |
|---|---|
| **Measured** | Script result: a ratio, a token relationship, a style that uses the token, code that stops type-checking, a component that sets that variant (`confirmed`, "whenever that part is shown"). |
| **Possible** | `possible`, `passesOn`, `unclear`, `namedInCode` until you have read the code, a component that only *renders* an affected one, and every judgment about meaning, hierarchy or consistency. |
| **Unknown** | Placement on other backgrounds, images or gradients; products outside this repository; how much products use a variant; products overriding tokens; what users will actually understand. Say it only when it bears on this answer. |

- Never add groups together into one "affected" number. "16 components use it, 4 of them in their default look" is right; "16 components will change" is not. Say "will" only for what is measured, "can" or "may" for the rest.
- Read `status` as given. `new-issue` is caused by the change. `existing-issue-*` was already failing: never present it as caused by the change, only as made worse if it is. `fixes-existing-issue` is worth saying.
- Ratios are compared unrounded and shown rounded down. Never re-round or declare a near miss a pass. A bare pass (4.51 against 4.5) is a pass; mention the thin margin once if a small shade adjustment would fail.
- Passing contrast is one WCAG 2.2 criterion, not "accessible" or "compliant". Text needs 4.5:1, or 3:1 when large (24px, or 18.66px bold): 1.4.3. Parts needed to identify a control or its state need 3:1: 1.4.11. Inactive controls are exempt.
- Color as the only cue (1.4.1) is a concern to raise only when the change removes another cue or makes two meanings look the same.
- Mention a secondary theme (`secondaryThemes`) only when the change causes or worsens a problem there.
- If something is in `notScanned`, the reach is incomplete: say so.

## Response

A designer should get the answer from the first two sentences.

- **Lead with the verdict**, in words, for the value tested: safe, safe with a condition, or a problem, and why.
- Then only what applies: what was measured, what to consider, and one recommendation, with a tested alternative when there is a problem. No empty headings, no risk score, no list of checks that found nothing.
- Give numbers for the themes that decide the answer and group the rest ("passes in every dark theme"). Use a small table only if themes really differ.
- For a removal: the verdict and what makes it easy or hard; what certainly has to change; what might; the closest replacement or the open decision; the recommendation. If nothing in the system uses it, say so and keep it to a short paragraph.
- For reach, give the count for each group and name the few a designer would notice first, grouped by what changes on screen ("selected states: Checkbox, Toggle, Tabs"). Offer the full list. Keep components that use the token apart from those that only contain one of them.
- For a change already made: what changed, what it means, then who acts next. One recommendation. Do not list the parts that are fine beyond a clause ("contrast still passes everywhere").
- Match the size of the change: a harmless one gets two or three sentences.
- State assumptions (shade, themes, component or token) in one line.
- No commands, selectors, file paths or status names unless asked. Do not offer to edit implementation, tokens or Figma.
