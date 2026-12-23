# Documentation and editorial standard

Reusable across design systems. Nothing here depends on Vibe; how it renders in Vibe is in vibe.md.

## Principles

- Include a section only when it holds meaningful, supported information. No empty sections, placeholder text, quotas (for example "three examples"), or exhaustive property descriptions.
- Every statement traces to a source (below). If it cannot, omit it, or surface it as a decision for the design owner.
- Say each thing once, in the section where it belongs.
- An example presented as live must behave as the surrounding text implies. Illustrations meant to be static (such as do/don't contrasts) need only look right.
- Document supported capabilities without inventing recommendations. Prioritize the options and distinctions that drive a design or implementation decision. Do not mirror the full API: the generated properties table already does that.
- Write for a designer first, then an engineer.

## Reading order for new documentation

A flexible order. Skip any section that would not add supported information.

1. **Overview and interactive preview**: what the component is and what it is for, in one or two sentences, with the primary interactive example.
2. **Usage**: when to use it, when not to, and which component to use instead.
3. **Anatomy**: a labelled diagram of the parts, only when it earns its place (see "Anatomy" below).
4. **Variants and states**: the options and states that help someone decide (for example size, emphasis, state). Show what is supported; add a sentence on when to choose one only where a source supports the distinction. Not every option needs an entry.
5. **Behaviour and interaction**: keyboard, focus, loading, disabled, error, controlled/uncontrolled, where the component has them.
6. **Design specifications and tokens**: sizes, spacing, radius and token names with values, only where sourced.
7. **Content guidelines**: label length, casing, tone, error wording, where there is supported guidance.
8. **Accessibility**: accessible name, keyboard, state announcement, exact prop names.
9. **Do's and don'ts**: include when an authoritative source supports the rule: approved existing guidance, a design annotation, or behaviour the implementation enforces. Prefer a practical visual contrast built from existing Storybook capabilities (live components rather than screenshots); a short written rule is fine where no visual helps. Never invent a rule or manufacture an example to fill the section. If nothing is supported, omit it. Do not restate Usage.
10. **Use cases and examples**: realistic compositions.
11. **Implementation and import**.
12. **Properties and API**: generated, never hand-written.
13. **Related components**: only real, resolvable ones.

## Anatomy

A diagram of the real component with numbered parts and a short description of each. It gives designers and engineers shared names for the parts.

**Include it when** the component has several distinct parts and at least one of these holds: some parts are optional, the page's guidance refers to parts by name, or the names are not obvious from looking. **Leave it out when** there is one part or an obvious pair, the component only arranges content given to it, the parts are really variants or states, or the evidence below is too thin. Leaving it out is a normal result: say so in a sentence only if the requester asked for anatomy.

**Which parts.** Identify them from evidence, never from how such components usually look:

| Source | Settles |
|---|---|
| Implementation | Whether the part ships, and when it renders |
| Figma layers and properties | Which parts the design treats as distinct, and their names |
| Existing page | The names readers already know. These win over Figma's, and both win over prop names |

- A part is something a person can see and would name. Wrappers, spacing, states (loading, error) and pseudo-elements such as placeholders are not parts; mention one under the part it belongs to if it matters.
- A part only in Figma has not shipped: leave it out and report it. A part only in code may be shown; report it if its name is a guess.
- List a part that is a component of its own as one part. Its insides belong on its own page.
- If sources disagree about what a part is, leave that part out and surface the question. If that leaves too little to be useful, leave out the diagram.

**Required or optional.** Optional means the component is complete and used as recommended without it; add "(optional)" to the name. A prop being optional in the types does not settle this: guidance may still require the part. Two parts that replace each other are not both optional; say so in the description.

**The example.** Use the live component in its most typical form, with realistic short content and every listed part visible. One diagram is normally enough. If no single example can show all the parts, leave out the rarer ones. Never fake a part, copy the component's markup or restyle it to get a picture.

**Descriptions.** One or two short sentences a designer can use: what the part is for, or what decides its look or presence. No prop names, sizes, token names or advice found elsewhere on the page. The rules in "Kinds of content" apply to every description.

**Keeping it right.** An existing diagram is approved content. Change it only when evidence shows it is wrong, and only the part concerned:

| What is wrong | Fix |
|---|---|
| A shipped part a reader would look for is missing | Add it where it reads naturally; numbers follow |
| A listed part no longer ships | Remove it |
| A part was renamed for users, or became optional or required | Correct its name |
| A description is no longer true | Correct that description |
| A marker finds nothing, or sits on the wrong element | Fix how it finds the part; keep the words |

Styling changes, new variants, renamed Figma layers and refactors that leave the same parts are not reasons to edit. Neither is preferring other parts, names, order or example content. If removals leave a diagram that no longer earns its place, surface that instead of deleting it.

## Kinds of content

| Kind | Rule |
|---|---|
| Generated (props, types, defaults, controls, example source) | Reuse the generator. Never retype it. A missing description is a source gap: report it, do not paper over it in prose. |
| Supported fact (value, behaviour, token binding, existing documented rule) | State it, citing the source in your own working. |
| Synthesized guidance (a recommendation clearly implied by several consistent sources) | May be written. Keep it modest, phrased as the evidence supports, and additive: it never replaces or restates approved guidance. |
| New design decision (a rule no source establishes: hierarchy, tone, when-not-to) | Do not invent. Leave it out and surface it concisely with a recommended wording. |

## Source authority

Authority depends on what is being established. There is no universal Figma-over-code or code-over-Figma ranking.

| Establishes | Authority |
|---|---|
| Documented design intent, design specifications, design-side token bindings | Figma |
| Shipped behaviour (including accessibility behaviour, defaults, states) | Implementation and tests |
| Token values and relationships | Token definitions |
| Editorial guidance and intentional design decisions | Approved existing documentation |
| Existing implementation examples | Stories |

## Comparing sources

- **Matching values are not matching bindings.** Two sources can show the same pixel value or colour while referencing different tokens. Document the binding from the source that owns it. Do not claim sources are "the same token" because values agree.
- **Equivalent visual results are not identical specifications.** A radius that looks the same may come from different tokens or units. State what each source specifies when it matters.
- **When sources disagree, ask whether it affects the documentation.** Many differences (naming, internal structure, unused variants) do not. Ignore those.
- **Preserve valid documented behaviour.** Do not overwrite a correct existing statement because another source phrases it differently.
- **A capability does not contradict guidance.** Implementation shows what the component can do; approved guidance says what the design recommends. Because a prop permits something, a rule advising against it is not wrong. Keep the guidance as written and, if the capability matters, document it separately. Only a statement that misdescribes what shipped (a prop that does not exist, a wrong default) is a demonstrable error. If guidance and product seem genuinely at odds, surface it as a decision; do not resolve it by editing the guidance.
- **A difference between design and code does not say which is wrong.** Either may be ahead, behind or deliberate. The table above says what each one establishes, not which should change. Lean to a side only on independent evidence: a failed accessibility requirement, a documented decision or token purpose, a test, or the source contradicting itself. Otherwise recommend who should decide and on what question.
- **Surface consequential conflicts** (a designer would pick the wrong option, or an engineer would write wrong code) in one or two sentences with a recommendation. Document only what is certain meanwhile. Never silently choose a winner.
- Independently synthesizing guidance from existing evidence is fine. A genuinely new decision is escalated, not written.

## Existing documentation

- **The page as you find it in the working tree is the baseline**, committed or not. Git history cannot show who approved wording or who wrote it, so the last commit is not the approved version, and uncommitted edits are treated as intentional. Use history only to understand a page, never to restore from it, unless the requester asks for that.
- **Safe to do** on any existing content, including uncommitted lines: add what is missing, fix factual errors (a nonexistent prop, a wrong default), and fix how an example works. **Not safe without a conflict decision:** rewording, reordering, removing or reverting anything the page already says, in particular lines that differ from the last commit. If your intended change would do that, leave the existing text, make the rest of the improvements, and surface the conflict in the reply with a recommendation. Otherwise proceed without asking.
- Preserve unrelated content, approved wording and the existing section order, unless restructuring was explicitly requested.
- Before replacing or restructuring a page, account for every approved editorial item: usage rules, do/don't pairs, content guidance, tips and examples. Carry each over (moving it to its new section if needed) or drop it only with a stated reason, such as the thing it describes no longer exists.
- Approved editorial guidance (usage rules, recommendations, content guidance, do/don't pairs) keeps its wording, scope and strength ("always", "never", "should"). Fix only typos. Do not soften, qualify, generalize, merge or paraphrase it: a reworded recommendation is a new recommendation and can change what it means. Moving it between sections is fine if it still applies to the same thing.
- Fill meaningful gaps. Correct factual errors (for example a prop name that does not exist). Leave the rest.
- No wholesale rewrites, formatting churn, punctuation normalization or reordering for taste.
- If the page already meets this standard for the component, change nothing.
- Apply the reading order above to new pages, not to existing ones.

## Language

Plain, concise, professional. Imperative or declarative sentences. Sentence-case headings. Name props, values and tokens exactly as the source spells them, in code formatting. No marketing language ("powerful", "seamless"), no filler ("it is important to note"), no unsupported superlatives, no placeholder copy.
