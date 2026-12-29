import { type ColourState } from "./Colours.types";

/** On the elements that count as hovered or focused */
const INTERACTION_ATTRIBUTE = "data-simulate";
/** On the preview that a style sheet is for */
export const PREVIEW_ATTRIBUTE = "data-simulation";

/** Not preceded by a backslash, which makes it part of a class name */
const INTERACTION = /(?<!\\):(hover|focus-visible|focus-within|focus)(?![\w-])/g;
const PSEUDO_ELEMENT = /::[\w-]+(\([^)]*\))?/g;
/** Browsers write a declaration without its value when a shorthand with a token was partly overridden */
const LOST_DECLARATION = /[{;]\s*(?!--)[\w-]+:\s*;/;
const RELATIVE_URL = /url\("(?![a-z]+:|[/#])([^"]+)"\)/gi;

/** Replaces each interaction with an attribute, which has the same specificity */
export const withSimulation = (css: string) =>
  css.replace(INTERACTION, (_, name) => `[${INTERACTION_ATTRIBUTE}~="${name}"]`);

/** Marks the elements that would match each pseudo-class. Returns false when the element was not found. */
export function markInteraction(component: HTMLElement, { interaction, selector }: ColourState["simulate"]) {
  const target = selector ? component.querySelector(selector) : component.firstElementChild;
  if (!target) return false;
  const isHover = interaction === "hover";
  // An element is also hovered, or has focus within it, when that is true for something inside it
  for (let element = target; element !== component; element = element.parentElement) {
    const names = isHover ? "hover" : element === target ? "focus focus-visible focus-within" : "focus-within";
    if (element.getAttribute(INTERACTION_ATTRIBUTE) !== names) element.setAttribute(INTERACTION_ATTRIBUTE, names);
  }
  return true;
}

/** Something that could make a preview differ from the real interaction */
export interface Limitation {
  component: HTMLElement;
  detail: string;
}

const matchesIn = (component: HTMLElement, selector: string) =>
  Array.from(component.querySelectorAll(selector.replace(PSEUDO_ELEMENT, "")));

/** The components that a rule applies to. Collects those that it cannot be copied exactly for. */
function affectedBy({ selectorText, cssText }: CSSStyleRule, components: HTMLElement[], limitations: Limitation[]) {
  const simulated = withSimulation(selectorText);
  return components.filter(component => {
    let matches: Element[];
    try {
      matches = matchesIn(component, simulated);
      // The page's own rule still applies to what only matches without the interaction, as with `:not(:hover)`
      if (simulated !== selectorText && matchesIn(component, selectorText).some(item => !matches.includes(item))) {
        limitations.push({ component, detail: `"${selectorText}" still applies during the interaction.` });
      }
    } catch {
      // Copying a rule that turns out not to apply is harmless
      return true;
    }
    if (matches.length > 0 && LOST_DECLARATION.test(cssText)) {
      limitations.push({ component, detail: `"${selectorText}" could not be copied completely.` });
    }
    return matches.length > 0;
  });
}

/** Copies the rules that apply inside the previews, with the conditions around them */
function copyRules(rules: CSSRuleList, components: HTMLElement[], limitations: Limitation[]): string {
  return Array.from(rules)
    .map(rule => {
      if ("selectorText" in rule) {
        const isUsed = affectedBy(rule as CSSStyleRule, components, limitations).length > 0;
        return isUsed ? withSimulation(rule.cssText) : "";
      }
      if (!("cssRules" in rule) || rule instanceof CSSKeyframesRule) return "";
      const content = copyRules((rule as CSSGroupingRule).cssRules, components, limitations);
      // Everything before the first brace is the condition, such as a media query or a layer
      return content && `${rule.cssText.slice(0, rule.cssText.indexOf("{"))}{${content}}`;
    })
    .join("\n");
}

function copySheet(sheet: CSSStyleSheet, components: HTMLElement[], limitations: Limitation[]) {
  if (sheet.disabled) return "";
  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    // Browsers do not allow reading styles from another origin, such as web fonts
    return "";
  }
  let css = copyRules(rules, components, limitations);
  // The copies are relative to the page instead of the file they came from
  if (sheet.href) css = css.replace(RELATIVE_URL, (_, path) => `url("${new URL(path, sheet.href)}")`);
  return css && sheet.media.mediaText ? `@media ${sheet.media.mediaText}{${css}}` : css;
}

/**
 * Shows interactions in the previews of one block, without changing the styles of the page.
 *
 * It copies every rule that applies in those previews, not only the ones for interactions. The copies come after the
 * originals and keep their order and specificity, so they decide between themselves as the originals would.
 */
export class Simulation {
  static isSupported = () => "CSSScopeRule" in window && "adoptedStyleSheets" in document;

  private sheet = new CSSStyleSheet();
  private css = "";

  constructor(private readonly id: string) {
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.sheet];
  }

  /** Follows the current styles of the page. Returns what could not be simulated exactly. */
  update(components: HTMLElement[]) {
    const limitations: Limitation[] = [];
    const content = Array.from(document.styleSheets, sheet => copySheet(sheet, components, limitations)).join("\n");
    const css = `@scope ([${PREVIEW_ATTRIBUTE}="${this.id}"]) {${content}}`;
    if (css !== this.css) {
      this.css = css;
      this.sheet.replaceSync(css);
    }
    return limitations;
  }

  dispose() {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== this.sheet);
  }
}
