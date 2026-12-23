# Documentation maintenance

Reusable across design systems. Handles "Update the X documentation", "Fix the accessibility issues" and "Fix it". It joins what already exists: detection in [changes.md](changes.md), editing rules in [standard.md](standard.md), and the boundaries, writing, validation and response rules in [SKILL.md](../SKILL.md). Only what is specific to maintenance is here.

A clear instruction to update or fix is the go-ahead. Do not ask for approval of the plan or of individual edits.

## 1. Work out what is being asked

- **Component:** the one named, otherwise the one this conversation is about. With neither, look at the records in the config's `stateDir`: if exactly one component has open findings, use it and name it in your reply; otherwise ask which one.
- **Findings:** "Update the docs" means every finding the docs can fix. A topic ("the accessibility issues") or a reference ("the second one", "it") means only those. "Fix it" after a report means everything reported there that the docs can fix. Leave other findings alone, but say in one line that they remain.
- Conversation tells you what they mean, never what is currently true. Step 2 establishes that.

## 2. Recheck

Run changes.md steps 1 to 7 now, even if a check just ran. Keep the Figma capture file for step 5. If Figma cannot be read, continue with findings that do not depend on it and say which ones you held back.

Before editing, note the docs folder as you found it (`git diff HEAD` on it, and the current text of the files you will touch). That is the baseline for step 4.

## 3. Decide what to edit

Edit for: open changes with impact `docs`, and discrepancies with owner `docs`, within the requested scope. Nothing else. No such finding means **no edits**: say the docs need nothing, and mention what is open elsewhere.

- **Design, code or decision findings are not fixed here.** Never touch implementation, tokens or Figma, and never bend the page to make one disappear: do not add a caveat or drop correct content just to close it. They stay in the record; mention them as step 6 says.
- Something that exists only in Figma has not shipped. Do not document it as available; it is a `decision` finding.
- **Asking for a fix is the decision standard.md requires** before changing existing wording, but only for the lines that carry that finding, and only as far as evidence supports. If correcting it would need a new design rule, leave the text and surface it.
- Fix a story when the finding is in the story. Change what is wrong in it and keep its id, name, content and purpose.
- For an anatomy diagram, fix only the parts the finding names (standard.md, "Keeping it right"). Adding a diagram to a page that has none is a documentation request, not a fix.
- Look for the same mistake elsewhere in this component's page and stories, and fix those too. Do not go looking for other improvements.
- If the fix would overwrite an uncommitted edit that appears deliberate and is not itself the error, hold it back and say so.

## 4. Edit and validate

SKILL.md steps 6 and 7. In addition:
- Diff your result against the step 2 baseline. Every changed line must trace to a finding in scope; undo, by editing, any that does not. Uncommitted edits that were there before must still be there.
- Test each fix against its finding, not just that the page renders: a corrected accessible name is read from the rendered element, a corrected value is compared with its source. If you could not run the test, reading the final source may be enough evidence for a text correction, but not for behaviour.

## 5. Settle

If `known` had no `checked` date, there is no comparison point yet: skip steps 1 and 3, so that the first real check still starts one. If nothing was recorded at all, there is nothing to settle.

1. Run `<check> check` again with the same capture file (without `--figma` if it has gone stale; documentation edits cannot change Figma). The script refuses to settle anything against an older check.
2. `close` each discrepancy the current files now disprove, with the evidence. Partly fixed stays open: `update` it to what remains.
3. `resolve --keys` for each change the page now demonstrably reflects, and for the `docs/` changes made by your own edits. If a `docs/` change also contains someone else's edits, resolve it only once you have read and assessed those too.
4. Everything else stays open. Never use `--all` here.

A finding whose fix you could not verify stays open; say so.

## 6. Respond

SKILL.md "Response to the requester", with:
- what was corrected, and what it means for someone using the page, one line per meaningful fix;
- what remains and who it belongs to (design, engineering, or a decision for them), each with a recommendation. If it was already known before this request, a short mention is enough;
- what could not be verified, if anything.
If nothing was edited, say so first and give the reason in a sentence.
