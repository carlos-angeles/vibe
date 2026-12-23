# Vibe configuration and Storybook conventions

Everything Vibe-specific lives here. Paths are relative to the repository root. If a path below does not exist, search for the equivalent rather than guessing; mention the discrepancy only if it blocks the work.

## Local configuration

Private Figma identifiers live in `.claude/orbit.local.json`. It is separate from the handoff file under `.orbit-local/`, which is not part of Orbit's behaviour and is never read as configuration.

```json
{ "figma": { "fileKey": "<key from figma.com/design/<fileKey>/...>" } }
```

1. Read the file. If it has `figma.fileKey`, use it.
2. If it is missing: run `git check-ignore -q .claude/orbit.local.json`. **Only if that succeeds (exit 0) may a key be written.** If it fails, write nothing, tell the requester the exclusion is missing and that it needs fixing first, and continue from code without Figma.
3. Once ignored, ask the requester once for the link to their Vibe UI Kit Figma library, extract `<fileKey>`, and write the file.
4. Never print the key in replies, docs, stories or commits.
5. Before any Figma call, call `create_session` with the file key and a short task description, then pass the returned session id on later Figma calls. Load the `figma-use` skill before `use_figma`.

## Source locations

| Source | Where |
|---|---|
| Public API | `packages/core/src/components/index.ts`, which re-exports each `@vibe/*` package under `packages/components/*` |
| Implementation | `packages/components/<package>/src/<Name>/`; some components still in `packages/core/src/components/<Name>/` |
| Documentation and stories | `packages/docs/src/pages/components/<Name>/` (`<Name>.mdx`, `<Name>.stories.tsx`, optional helpers and assets). Storybook picks up any `*.mdx`/`*.stories.tsx` under `packages/docs/src/`, so a new folder needs no registration. |
| Tokens | Definitions in `packages/style/src/themes/*.scss`; generated `tokens.json` after a build. Component styles are the `*.module.scss` beside the implementation. |
| Documentation blocks | `packages/storybook-blocks/src/components/` (package `vibe-storybook-components`) |
| Related-components registry | `packages/docs/src/layout/related-components/component-description-map.tsx` |
| Resolved props (aid) | `packages/core/dist/metadata.json`, only if the package has been built |

## Resolving a component

Run `node .claude/skills/orbit-document/scripts/orbit-check.mjs find --component "<what they said>"`. It ignores case, spacing, plurals and a trailing "component", knows common aliases, and writes nothing. Use it for every request, before reading sources; do not guess paths from the name. The other scripts accept the same names.

- `component`: the exported name. `null` means the name covers a group (Tabs is TabList, Tab, TabPanels, ...): treat the group as the subject.
- `unit`: the component whose docs folder, sources and comparison record it shares. A part such as MenuItem belongs to Menu: check the unit, then answer about the part. Document it on its own page if the folder has one, otherwise on the parent's page.
- `implementation` and `docs`: the folders to read, all of them. Empty `docs` means it has no page yet; a public component can still be documented.
- `public: false`: internal, so not documentable on request. Say so.
- `problem` with `options`: ask a one-line question listing them. With no options, say you could not find it and ask what they mean. If the word plainly describes one component's purpose, you may suggest it, but do not proceed on a guess.
- `known`: findings and decisions already recorded for the unit (SKILL.md, "Findings and decisions"). For a part, use those that concern it.
- `missing`: a source listed in the config is gone. Find where it moved, and say the check is incomplete.

**A component is public if `@vibe/core` exports it**, not if it has a docs folder. Hooks, contexts and utilities are not components for this purpose. Names that the code structure cannot explain are in `vibe.config.json`: `components` (parts and sources outside the component's own folder) and `aliases` (a list means it is ambiguous, so ask). Do not edit them during a request.

`dist/metadata.json`, when present, is a hint for resolved `props` and `storyUrl` only; it lists some things that are not public.

A folder can hold several pages (Dropdown has a parent, a Basic and a Box mode page). Treat the folder as the unit and read all its pages. A public component with no folder gets a new `packages/docs/src/pages/components/<Name>/` folder.

## The component's public interface

Do not assume a dedicated `<Name>.types.ts`. Props may be declared in a types file, inline in the component file, or inherited (`extends` other props interfaces, native element attributes, shared base props such as `VibeComponentProps`, or ARIA attribute types). Follow the chain from the exported name through re-exports to the source, and include inherited props that are meaningful to users. If `dist/metadata.json` exists, its `props` list is the resolved set; otherwise read the interfaces. Use exact prop names as declared (for example `aria-label`, not `ariaLabel`).

## Retrieving Figma data (read-only, targeted)

1. **Page names first.** `figma.root.children` gives page names and ids without loading pages. Pages in this library are named after components or groups, often with a decorative prefix. Normalize names (lowercase, keep letters and digits only) and prefer a page whose normalized name equals the component's; use a substring match only when there is no exact one, since several pages can contain the same word. Load only the matching page.
2. **Scan only a matched page** with `findAllWithCriteria({ types: ["COMPONENT_SET", "COMPONENT"] })`, returning id, name and variant count. Only if nothing matches, widen to pages whose names suggest a group (for example inputs, navigation, feedback), then to a name search across remaining pages, one `use_figma` call per page. `search_design_system` does not index this library.
3. **Read what you need.** From the set: property definitions (on the set only, never on a variant) and its description. From variants: pick those that answer the question at hand. Typical needs are the default variant for specifications, and the specific size, state or colour variant when documenting that detail. Read dimensions, padding, radius and `boundVariables`, resolving ids with `figma.variables.getVariableByIdAsync` (name, collection, value per mode, literal or alias).
4. If no page matches after widening, treat Figma as unavailable for this component: document from implementation, tests and tokens, and say there is no design source.
5. Return small structures (names, ids, counts). Keep every call read-only.

## Removing a variant (impact analysis)

- **Same names, separate lists.** `IconButton` takes `kind` and `color` from Button but has its own sizes and sets its own dimensions, so removing a Button size does not touch it. `MenuButton`, `Avatar`, `Loader` and others also have their own `xs`.
- **Hidden use.** ButtonGroup draws its options with tertiary buttons whatever its own `kind`. IconButton is tertiary by default.
- **Figma and code differ:** Button's `xxs` is not in the Figma library, and Figma lists Brand as a kind where code has it as a color.
- **Process:** a removed value is a breaking change, released in a major version with an entry in the migration guide (`packages/docs/src/pages/migration-guide/`) and, when the replacement is mechanical, a codemod in `packages/codemod/`. The existing codemods for older versions still output today's values (`upgradeToolsThatProduceIt`), so they would need the new value too. Implementing it belongs to the `vibe-breaking-change` skill; name it only if the requester wants to go ahead.

## Themes and color meaning (impact analysis)

Settings are under `impact` in `vibe.config.json`: theme classes, page surfaces, token pairs to test, source folders, the public entry file and the upgrade tools.

- **Token purposes** are documented in `packages/shared/src/utils/colors-vars-map.ts`. This is the evidence for what a color means in Vibe (for example `--negative-color`: "negative action/state (delete, error...)"). Also check the component's own color variants.
- **Themes:** Light, Dark and Black, each with an optional Rebrand layer that redefines many tokens. Hacker is a novelty theme and is treated as secondary.
- **Primary is a family.** In Light, Dark and Black, `--primary-hover-color`, `--primary-selected-color`, `--primary-selected-hover-color` and `--primary-highlighted-color` have their own values and do not follow `--primary-color`. The shared focus ring uses `--primary-hover-color` plus a fixed blue.
- **Accent:** `--accent-color` (checked, selected and progress states) follows primary in the base themes and brand in Rebrand.
- **Colors set in code:** Button's `on-primary-color` text takes the parent's background; Loader picks tokens by name. `ThemeProvider` lets products override primary, brand and accent tokens at runtime.
- **Figma and code names:** the Figma library's Light, Dark and Black modes match the themes of the same name; it has no Rebrand or Hacker mode, so Figma changes are measured in those three only. Variable names equal token names without `--`. Figma's "Color" and "Kind" options map to Button's `color` and `kind`, except Brand (see above).
- **Input labels** come from the internal `FieldLabel` (TextField, NumberField, Dropdown). TextArea has its own label style. Labels have no background of their own.

## Anatomy diagrams

What to include and how to word it is in standard.md, "Anatomy". Use the shared block `packages/docs/src/layout/anatomy/Anatomy.tsx`; read its `AnatomyPart` type for the options. Button and TextField are the approved examples of the pattern, not a list of parts to copy.

- **Evidence in Figma:** the property definitions (booleans and instance swaps usually mean optional parts), and the layer tree of the default variant: names, types and visibility only. Look at a second variant only if a part is missing from the default.
- **Where:** `<Name>Anatomy` in the page's `<Name>.stories.helpers.tsx`, shown under `## Anatomy`, directly after `## Usage` (or where Usage would be). Not in a `Canvas`, whose frame stays white in Dark. The page needs at least one story, or the toolbar theme does not reach the diagram. Give the example its own `id`.
- **Finding each part**, in order of preference:
  1. `data-part` on something you pass in: a child, or an icon given as a small wrapper component.
  2. `selector` with the component's `data-vibe` root, a semantic element (`label`, `input`) or a role or accessible name.
  3. `selector` with a `data-testid` the component sets itself.

  Never use generated class names or position (`:nth-child`), and never change the component to make a part findable. If a part cannot be reached, leave it out and say so.
- **Order:** the whole component first if it is a part, then the row above from left to right, then the row below. Use `side: "bottom"` for parts in the lower half and for the whole component, so lines do not cross other parts.
- **Width:** wrap a component that fills its container in a `div` with a fixed typical width that fits a narrow page.
- **What the block cannot show:** parts rendered outside it (dialogs, menus and tooltips that open in a portal) or only after interaction, and long vertical stacks where lines would cross. If the component's own props cannot show them in place, leave out the diagram and say why. Do not change the block for one component; report the limit.

## Documentation page structure

Existing pages follow: `<Meta of>` → `# Name` + intro → Overview `Canvas` → Import → `## Props` → `## Usage` → `## Anatomy` (some pages) → `## Accessibility` → `## Variants` → `## Do's and Don'ts` → `## Use cases and examples` → `## Related components`. **Do not reorder existing pages.**

For new pages, map the standard's reading order to MDX:

| Standard section | MDX |
|---|---|
| Overview and preview | `<Meta of={Stories} />`, `# Name`, intro, `<Canvas of={Stories.Overview} />` |
| Usage | `## Usage` with `<UsageGuidelines guidelines={[...]} />`; optional `<Tip>` |
| Anatomy, Variants and states, Behaviour | `## Anatomy`, `## Variants` (`###` per distinction, with a `Canvas`), `## Behaviour` |
| Design specifications and tokens | `## Design specifications` (see TokenTable below) |
| Content guidelines | `## Content guidelines` |
| Accessibility | `## Accessibility` (below) |
| Do's and don'ts | `## Do's and Don'ts` with `<ComponentRules>` |
| Use cases | `## Use cases and examples` |
| Implementation and import | `## Import` with a `js` code block |
| Properties and API | `## Props` with `<PropsTable />` |
| Related components | `## Related components` with `<RelatedComponents componentsNames={[...]} />` |

Use `### Import` under the overview only when editing an existing page that already does.

### Accessibility format (load-bearing)

The metadata extractor (`packages/core/src/scripts/extract-accessibility.ts`) reads the exact heading `## Accessibility` followed by a `<UsageGuidelines guidelines={[ ... ]} />` array. Keep that heading and array shape exactly. Items are strings or JSX fragments with `<code>` for prop names.

### Documentation blocks

The authority is `docs.components` in `packages/docs/.storybook/preview.tsx`; re-read it if in doubt.

- **Globally available in MDX (no import):** `Canvas`, `PropsTable`, `Controls`, `ComponentName`, `SectionName`, `Link`, `ComponentRules`, `UsageGuidelines`, `FunctionArguments`, `FunctionArgument`, `RelatedComponent`, `RelatedComponents`, `Frame`, `StorybookLink`, `Tip`, `UnstyledList`, `UnstyledListItem`, `AlphaWarning`, `DeprecatedWarning`.
- **Imported explicitly:** `Meta` from `@storybook/blocks`; the component and its icons from `@vibe/core` / `@vibe/icons`; the page's stories; `createComponentTemplate` and any other block not listed above from `vibe-storybook-components`.
- **`TokenTable` is not globally registered.** It is exported by `vibe-storybook-components` and takes `theadData: string[]` and `tbodyData: { id: string; items: string[] }[]`. Cells are plain strings, with no code formatting, links or captions. It is currently used only by foundations pages, through a small wrapper component. For a specifications table in MDX, add `import { TokenTable } from "vibe-storybook-components";` (the same package other component pages already import from) and verify it renders. Use it only for a compact table of three or more rows (for example property, value, token). For one or two facts, write a sentence.

Existing Do's and Don'ts use `<ComponentRules rules={[{ positive: { component, description }, negative: { component, description } }]} />` with live components, often wrapped in `DialogContentContainer` and styled by a page-scoped `<Name>.stories.scss`. Keep those supporting files and helpers (for example a `Tip` helper in `<Name>.stories.helpers.tsx`) while the page still uses them. Remove only what no longer has a reference.

`PropsTable` and `Canvas` render from story metadata; the props table comes from TypeScript and JSDoc, so a prop with no description is a source gap to report, not something to fix in MDX or JSDoc.

`RelatedComponents` renders an **empty section** for any name missing from `component-description-map.tsx`, with no error. Only list names that are keys in that map. If a useful related component is missing, leave it out and mention it; adding it means changing shared infrastructure.

### Stories

- Follow the component's existing story file and similar components, not `.cursor/rules/storybook-stories.mdc` where they conflict (that rule file is partly out of date; background only).
- Pattern: default export with `title: "Components/<Name>"`, `component`, and `argTypes`/`decorators` from `createStoryMetaSettingsDecorator`; an interactive `Overview` story; one concept per story; string-literal prop values.
- A story shown in a live `Canvas` must be operable. Controlled props such as `checked` or `value` need a state handler, or use the uncontrolled form (`defaultChecked`, `defaultValue`); a controlled prop with no handler makes the example read-only. Static illustrations, such as `ComponentRules` contrasts, are exempt. This applies to examples you reuse or restore, not only ones you write: if an existing live example does not respond, fix its wiring and leave its content and wording unchanged.
- Add a story only when a supported capability has no example. Do not add an `aria-label` that repeats the visible text.

## Validation

Run what is proportionate and say which checks actually ran.

1. **Names:** every prop, value and token named in prose or `guidelines` exists in the public interface or token source (grep each).
2. **References:** every `Stories.X` used in MDX is exported; every `RelatedComponents` name is a key in the map; imports resolve; any non-global block used is imported.
3. **Format:** the Accessibility heading and `guidelines` array are intact.
4. **Storybook:** if running (`curl -s -o /dev/null -w "%{http_code}" http://localhost:7008/`), fetch `http://localhost:7008/index.json`, confirm the docs entry and story ids exist, then open the docs page in whatever browser tooling is available and confirm it renders without an error overlay. If not running, start it in the background with `yarn workspace @vibe/docs storybook --ci --no-open` using the Node version in `.nvmrc`. If it cannot start, say rendering was not verified. Do not run production builds.
5. **Interaction:** for every example presented in a live `Canvas` (reused and restored ones included), operate it in the browser with mouse and keyboard and confirm the visible state changes as the text beside it says. Rendering without errors does not show this. If no browser tooling is available, report that interaction was not verified.
6. **Anatomy**, if the page has a diagram and you changed it, or the component's structure changed: run `node .claude/skills/orbit-document/scripts/anatomy-check.mjs --component <Name> --out <temporary folder>`. It measures the diagram in the views set in `vibe.config.json` and reports parts not found or cut off, overlapping markers and lines that cross text. It cannot tell whether a marker is on the *right* element, so compare each part's `pointsAt` with its name and look at the screenshots, one wide and one dark at least. Fix problems with the example's content, `side` or `selector`. If it cannot run, say the diagram was not verified.
7. **Lint/format:** run the repository's configured formatter or linter on changed files if it covers MDX and stories; otherwise skip and say so.

Storybook link for the requester: `http://localhost:7008/?path=/docs/components-<name-lowercase>--docs`, confirmed against `index.json`.
