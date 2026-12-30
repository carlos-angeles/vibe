import { type AccessibilityObservation } from "./Accessibility.types";

/** What the `focus` observation shows while nothing in the preview has focus */
export const OUTSIDE_EXAMPLE = "Outside example";
export const NO_NAME = "No accessible name";

export interface Observed {
  /** Null when it could not be established */
  value: string | null;
  /** What gave an element its name, for example "aria-label" */
  from?: string;
  /**
   * Why there is no value: nothing matches, everything that matches is hidden, or the element does not say. Hidden
   * elements are never read, because they are not what a reader sees or uses.
   */
  limitation?: "target-missing" | "target-hidden" | "not-determined";
}

/** A reference from one element to another, as it is in the DOM */
export interface Relationship {
  attribute: string;
  /** The id of the element that has the attribute, or its role when it has none */
  from: string;
  to: string;
  /** Whether an element with that id is on the page. Components can refer to parts that are not rendered yet. */
  isResolved: boolean;
}

const REFERENCES = [
  "aria-activedescendant",
  "aria-controls",
  "aria-describedby",
  "aria-details",
  "aria-errormessage",
  "aria-labelledby",
  "aria-owns",
  "for"
];

const NAMED_BY_CONTENT = [
  "button",
  "cell",
  "checkbox",
  "columnheader",
  "heading",
  "link",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "row",
  "rowheader",
  "switch",
  "tab",
  "tooltip",
  "treeitem"
];

/** Browsers leave the content of these out of the name of an element around them. Their own name can be part of it. */
const NAMED_BY_AUTHOR = [
  "alert",
  "alertdialog",
  "application",
  "article",
  "banner",
  "blockquote",
  "complementary",
  "contentinfo",
  "dialog",
  "document",
  "feed",
  "figure",
  "grid",
  "group",
  "img",
  "log",
  "main",
  "marquee",
  "menu",
  "menubar",
  "navigation",
  "note",
  "radiogroup",
  "rowgroup",
  "search",
  "separator",
  "status",
  "table",
  "tablist",
  "tabpanel",
  "timer",
  "toolbar",
  "tree",
  "treegrid"
];

/** Roles that cannot have a name, and controls that add their value instead, which is not read here */
const TITLE_UNUSED_ROLES = [
  "caption",
  "code",
  "definition",
  "deletion",
  "emphasis",
  "generic",
  "insertion",
  "mark",
  "meter",
  "none",
  "paragraph",
  "presentation",
  "progressbar",
  "scrollbar",
  "searchbox",
  "slider",
  "spinbutton",
  "strong",
  "subscript",
  "suggestion",
  "superscript",
  "term",
  "textbox",
  "time"
];

/** The same for elements without a `role` attribute */
const TITLE_UNUSED_ELEMENTS = [
  "a:not([href]), b, bdi, bdo, br, cite, code, data, dd, del, dfn, div, dt, em, i, ins, kbd, mark, p, picture, pre, q",
  "s, samp, slot, small, span, strong, sub, summary, sup, time, u, var",
  "audio, details, embed, input, meter, progress, select, textarea, video"
].join(", ");

const INPUT_ROLES: Record<string, string> = {
  button: "button",
  checkbox: "checkbox",
  email: "textbox",
  number: "spinbutton",
  radio: "radio",
  range: "slider",
  reset: "button",
  search: "searchbox",
  submit: "button",
  tel: "textbox",
  text: "textbox",
  url: "textbox"
};

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const normalise = (text: string) => text.replace(/\s+/g, " ").trim();
const idsIn = (element: Element, attribute: string) =>
  (element.getAttribute(attribute) ?? "").split(/\s+/).filter(Boolean);

/** Controls that are only hidden from view, such as a clipped or transparent native input, count as rendered */
function isRendered(element: Element) {
  for (let current = element; current; current = current.parentElement) {
    if (getComputedStyle(current).display === "none") return false;
  }
  return !["hidden", "collapse"].includes(getComputedStyle(element).visibility);
}

/** Null for elements whose role is not known here, which is better than a wrong one */
export function roleOf(element: Element): string | null {
  const [explicit] = (element.getAttribute("role") ?? "").split(/\s+/).filter(Boolean);
  if (explicit) return explicit;
  if (element instanceof HTMLInputElement) return INPUT_ROLES[element.type] ?? null;
  if (element instanceof HTMLButtonElement) return "button";
  if (element instanceof HTMLTextAreaElement) return "textbox";
  if (element instanceof HTMLAnchorElement) return element.hasAttribute("href") ? "link" : null;
  if (element instanceof HTMLHeadingElement) return "heading";
  return null;
}

/** Names from attributes are words of their own too, even beside text in the same line */
const asWords = (text: string) => (text ? ` ${text} ` : "");
const isPresentational = (element: Element) => ["none", "presentation"].includes(roleOf(element));

/**
 * The title of an element inside the one that is being named. Browsers only use it on elements that can have a name:
 * the title of a plain `span` is a tooltip and no more, unless `aria-labelledby` refers to the element or one around it.
 */
function titleOf(element: Element, isReferenced: boolean) {
  const isUnused = element.hasAttribute("role")
    ? TITLE_UNUSED_ROLES.includes(roleOf(element))
    : element.matches(TITLE_UNUSED_ELEMENTS) && !element.hasAttribute("tabindex");
  if (isPresentational(element) || (isUnused && !isReferenced)) return "";
  return element.getAttribute("title")?.trim() ?? "";
}

/**
 * The text that a rendered element contributes to a name. `exclude` is the element that is being named.
 * `isReferenced` is for what `aria-labelledby` refers to. References are not followed from there.
 */
function contributionOf(element: Element, exclude: Element, isReferenced: boolean): string {
  const label = (!isReferenced && labelledBy(element)) || element.getAttribute("aria-label")?.trim();
  if (label) return asWords(label);
  if (element instanceof HTMLImageElement) {
    if (isPresentational(element)) return "";
    // An empty alt makes an image decorative, whatever its title says
    if (element.hasAttribute("alt")) return asWords(element.alt);
  }
  // The content of an SVG is where its own name is
  const isContentUnused =
    !isReferenced && !(element instanceof SVGElement) && NAMED_BY_AUTHOR.includes(roleOf(element));
  const content = isContentUnused ? "" : contentOf(element, exclude, isReferenced);
  const title = content.trim() ? "" : titleOf(element, isReferenced);
  return title ? asWords(title) : content;
}

function textOf(node: Node, exclude: Element, isReferenced = false): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (!(node instanceof Element) || node === exclude) return "";
  if (node.getAttribute("aria-hidden") === "true" || !isRendered(node)) return "";
  const text = contributionOf(node, exclude, isReferenced);
  // Words in separate boxes are separate words
  return getComputedStyle(node).display === "inline" ? text : ` ${text} `;
}

const contentOf = (element: Element, exclude: Element, isReferenced = false) =>
  Array.from(element.childNodes)
    .map(node => textOf(node, exclude, isReferenced))
    .join("");

/** What `aria-labelledby` refers to counts even when it is hidden */
const labelledBy = (element: Element) =>
  normalise(
    idsIn(element, "aria-labelledby")
      .map(id => document.getElementById(id))
      .filter(Boolean)
      .map(label => contributionOf(label, null, true))
      .join(" ")
  );

/**
 * The accessible name, by the steps of https://www.w3.org/TR/accname-1.1/ that components in examples depend on. Where
 * the steps leave room, such as for the title of nested elements, it does what Chromium does. It leaves out generated
 * content and the values of controls inside labels. A browser's accessibility tree is what settles it.
 */
export function nameOf(element: Element): { name: string; from?: string } {
  const candidates: [from: string, name: () => string][] = [
    ["aria-labelledby", () => labelledBy(element)],
    ["aria-label", () => element.getAttribute("aria-label") ?? ""],
    [
      "label",
      () =>
        Array.from((element as HTMLInputElement).labels ?? [])
          .map(label => textOf(label, element))
          .join(" ")
    ],
    ["alt", () => (element instanceof HTMLImageElement ? element.alt : "")],
    ["content", () => (NAMED_BY_CONTENT.includes(roleOf(element)) ? contentOf(element, null) : "")],
    ["title", () => element.getAttribute("title") ?? ""]
  ];
  for (const [from, read] of candidates) {
    const name = normalise(read());
    if (name) return { name, from };
  }
  return { name: "" };
}

const isDisabled = (element: Element) =>
  element.matches(":disabled") || Boolean(element.closest("[aria-disabled='true']"));

export function stateOf(element: Element): string | null {
  const role = roleOf(element);
  const states: string[] = [];
  const isNative = element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type);
  // Browsers use the native state of a checkbox and ignore what aria-checked says
  const checked = isNative
    ? element.indeterminate
      ? "mixed"
      : String(element.checked)
    : element.getAttribute("aria-checked");
  if (role === "switch") states.push(checked === "true" ? "On" : "Off");
  else if (checked) states.push({ true: "Checked", mixed: "Partly checked" }[checked] ?? "Not checked");

  const add = (attribute: string, on: string, off: string) => {
    const value = element.getAttribute(attribute);
    if (value === "true" || value === "false") states.push(value === "true" ? on : off);
  };
  add("aria-selected", "Selected", "Not selected");
  add("aria-pressed", "Pressed", "Not pressed");
  add("aria-expanded", "Expanded", "Collapsed");
  if (isDisabled(element)) states.push("Disabled");
  else if (states.length === 0 && "disabled" in element) states.push("Enabled");
  return states.length > 0 ? capitalise(states.join(", ").toLowerCase()) : null;
}

/** Counts every radio button, although browsers make one stop of those that share a name */
function tabStopsOf(element: Element) {
  const stops = [element, ...Array.from(element.querySelectorAll("*"))].filter(
    item =>
      (item as HTMLElement).tabIndex >= 0 && !item.matches(":disabled") && !item.closest("[inert]") && isRendered(item)
  ).length;
  return stops === 0 ? "Skipped" : stops === 1 ? "One tab stop" : `${stops} tab stops`;
}

function readFocus(preview: Element): Observed {
  const focused = document.activeElement;
  if (focused === preview || !preview.contains(focused)) return { value: OUTSIDE_EXAMPLE };
  const { name, from } = nameOf(focused);
  return { value: name || capitalise(roleOf(focused) ?? "") || null, from };
}

export function observe(preview: Element, observation: AccessibilityObservation): Observed {
  if (observation.kind === "focus") return withLimitation(readFocus(preview));

  const matches = Array.from(preview.querySelectorAll(observation.selector));
  const element = matches.find(isRendered);
  if (!element) return { value: null, limitation: matches.length > 0 ? "target-hidden" : "target-missing" };
  return withLimitation(readElement(preview, element, observation.kind));
}

const withLimitation = (observed: Observed): Observed =>
  observed.value === null ? { ...observed, limitation: "not-determined" } : observed;

function readElement(
  preview: Element,
  element: Element,
  kind: Exclude<AccessibilityObservation["kind"], "focus">
): Observed {
  switch (kind) {
    case "name": {
      const { name, from } = nameOf(element);
      return { value: name || NO_NAME, from };
    }
    case "role":
      return { value: capitalise(roleOf(element) ?? "") || null };
    case "state":
      return { value: stateOf(element) };
    case "tab-stops":
      return { value: tabStopsOf(element) };
    case "controller": {
      const controller = Array.from(preview.querySelectorAll("[aria-controls]")).find(
        candidate => element.id && idsIn(candidate, "aria-controls").includes(element.id)
      );
      return { value: (controller && nameOf(controller).name) || null };
    }
  }
}

export const readRelationships = (preview: Element): Relationship[] =>
  Array.from(preview.querySelectorAll("*")).flatMap(element =>
    REFERENCES.flatMap(attribute =>
      idsIn(element, attribute).map(to => ({
        attribute,
        from: element.id || roleOf(element) || element.localName,
        to,
        isResolved: document.getElementById(to) !== null
      }))
    )
  );

/** Ids inside the preview that something else on the page has too, which breaks references to them */
export function readDuplicateIds(preview: Element) {
  const counts = new Map<string, number>();
  document.querySelectorAll("[id]").forEach(({ id }) => counts.set(id, (counts.get(id) ?? 0) + 1));
  const ids = Array.from(preview.querySelectorAll("[id]")).map(({ id }) => id);
  return Array.from(new Set(ids)).filter(id => id && counts.get(id) > 1);
}
