import { type ColourElement, type ColourSource, type ColourTarget, type ColourToken } from "./Colours.types";
import { alphaOf, changedValue, formatColour, isAlias, referencesIn, shadowColour } from "./values";

/** The tokens a value was built from */
export interface References {
  /** The value as written, when it is more than another token */
  expression?: string;
  references: TokenPath[];
}

export interface TokenPath extends References {
  token: string;
  layer?: string;
  /** The final value, formatted when it is a colour */
  value: string;
}

/**
 * How far the rendered component supports a source.
 * - `followed`: the colour changed with every token it refers to
 * - `matched`: it has no tokens, and gives the same colour. That it is written there rests on the source alone.
 * - `unestablished`: there is no source to check
 * - `contradicted`: the component shows another colour, or does not follow a token
 * - `unavailable`: there was no colour to read
 */
export type Verification = "followed" | "matched" | "unestablished" | "contradicted" | "unavailable";

/** Something the block could not confirm. Never shown to readers, see `ColoursReport`. */
export interface Problem {
  code:
    | "source-contradicted"
    | "colour-unavailable"
    | "references-contradicted"
    | "references-not-tested"
    | "sources-overlap"
    | "interaction-unsupported"
    | "interaction-target-missing"
    | "interaction-inexact";
  /** Element id */
  element?: string;
  /** The source or token as it was described */
  claim?: string;
  detail?: string;
}

export interface ColourReading {
  id: string;
  name: string;
  verification: Verification;
  /** The computed colour, or null when it could not be read */
  colour: string | null;
  isTranslucent: boolean;
  value: string;
  /** `unconfirmed` unless the source was followed or matched */
  kind: "token" | "expression" | "literal" | "none" | "unconfirmed";
  /** The source value, as a token name when it is one. Empty when unconfirmed. */
  source: string;
  /** What is behind the source */
  path: References;
  note?: string;
}

interface Context {
  /** The rendered component's container */
  component: HTMLElement;
  /** The element that has the theme. Tokens are only changed inside it. */
  scope: HTMLElement;
  /** An empty element that converts colours to the form the browser computes */
  converter: HTMLElement;
  tokens: Record<string, ColourToken>;
  report: (problem: Problem) => void;
}

const EVALUATED = "--colours-evaluated";

const tokenValue = (element: Element, token: string) => getComputedStyle(element).getPropertyValue(token).trim();

/** Changes a custom property while reading, before the browser paints. It has to be restored for the next reading. */
function withProperty<T>(elements: HTMLElement[], property: string, value: string, read: () => T): T {
  const previous = elements.map(({ style }) => style.getPropertyValue(property));
  elements.forEach(({ style }) => style.setProperty(property, value));
  try {
    return read();
  } finally {
    elements.forEach(({ style }, index) =>
      previous[index] ? style.setProperty(property, previous[index]) : style.removeProperty(property)
    );
  }
}

function toColour(value: string, converter: HTMLElement) {
  if (!CSS.supports("color", value)) return null;
  converter.style.color = value;
  return getComputedStyle(converter).color;
}

function format(value: string, converter: HTMLElement) {
  const colour = toColour(value, converter);
  return colour ? formatColour(colour) : value;
}

/** A value as the browser would use it on an element, with its tokens replaced */
const evaluate = (element: HTMLElement, value: string) =>
  withProperty([element], EVALUATED, value, () => tokenValue(element, EVALUATED));

const changeOf = (element: HTMLElement, token: string, converter: HTMLElement) => {
  const value = tokenValue(element, token);
  return changedValue(value, toColour(value, converter) !== null);
};

function findTarget({ selector }: ColourTarget, component: HTMLElement) {
  return (selector ? component.querySelector(selector) : component.firstElementChild) as HTMLElement | null;
}

/** The colour a target shows, or null when it has nothing to show it on */
function readTarget(element: HTMLElement, { pseudo, property, shadow = 0 }: ColourTarget): string | null {
  const style = getComputedStyle(element, pseudo);
  if (pseudo && ["none", "normal"].includes(style.content)) return null;
  switch (property) {
    case "box-shadow":
      return shadowColour(style.boxShadow, shadow);
    case "outline-color":
      return style.outlineStyle === "none" ? null : style.outlineColor;
    case "border-color": {
      const sides = ["top", "right", "bottom", "left"].filter(
        side => parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0
      );
      const colours = new Set(sides.map(side => style.getPropertyValue(`border-${side}-color`)));
      // One colour is only true for the border when all of its sides match
      return colours.size === 1 ? [...colours][0] : null;
    }
    default:
      return style.getPropertyValue(property);
  }
}

/** Finds the declaration that applies, on the closest element that has one, as inheritance does */
function findDeclaration({ declarations }: ColourToken, from: HTMLElement) {
  for (let element = from; element; element = element.parentElement) {
    const { value } = declarations.filter(({ selector }) => element.matches(selector)).pop() ?? {};
    if (value !== undefined) return { value, element };
  }
  return null;
}

/** Whether a declaration gives the token its current value, and changes with every token it refers to */
function isDeclaredAs(token: string, value: string, element: HTMLElement, { scope, converter }: Context) {
  const current = tokenValue(element, token);
  // Changing tokens outside the preview would affect the page, so there only the value is compared
  const isInside = scope.contains(element);
  const evaluated = evaluate(isInside ? element : scope, value);
  if (format(evaluated, converter) !== format(current, converter)) return false;
  return (
    !isInside ||
    referencesIn(value).every(reference =>
      withProperty(
        [element],
        reference,
        changeOf(element, reference, converter),
        () => tokenValue(element, token) !== current
      )
    )
  );
}

function readToken(token: string, element: HTMLElement, context: Context, visited: string[] = []): TokenPath {
  const { tokens, converter, report } = context;
  const value = tokenValue(element, token);
  const definition = tokens[token];
  const path: TokenPath = { token, layer: definition?.layer, value: format(value, converter), references: [] };
  if (!definition || !value || visited.includes(token)) return path;

  const declaration = findDeclaration(definition, element);
  if (!declaration || !isDeclaredAs(token, declaration.value, declaration.element, context)) {
    report({ code: "references-contradicted", claim: token });
    return path;
  }
  const references = referencesIn(declaration.value);
  if (references.length > 0 && !context.scope.contains(declaration.element)) {
    report({
      code: "references-not-tested",
      claim: token,
      detail: "Declared outside the preview, so only its value was compared."
    });
  }
  return {
    ...path,
    expression: references.length > 0 && !isAlias(declaration.value) ? declaration.value : undefined,
    references: references.map(reference => readToken(reference, element, context, [...visited, token]))
  };
}

/** Equal colours do not prove that a component uses a token, so each token is changed to see the colour follow it */
function followsSource(
  value: string,
  colour: string,
  element: HTMLElement,
  target: ColourTarget,
  { component, converter }: Context
) {
  if (format(evaluate(element, value), converter) !== formatColour(colour)) return false;
  // Colours can be inherited, so the token may be used by an element around the target
  const elements: HTMLElement[] = [component];
  for (let current = element; current !== component; current = current.parentElement) elements.push(current);
  return referencesIn(value).every(token =>
    withProperty(elements, token, changeOf(element, token, converter), () => readTarget(element, target) !== colour)
  );
}

const kindOf = (value: string, colour: string): ColourReading["kind"] => {
  if (isAlias(value)) return "token";
  if (referencesIn(value).length > 0) return "expression";
  return alphaOf(colour) === 0 ? "none" : "literal";
};

/** Stands for an element whose colour cannot be known, for example because its state could not be shown */
export const unavailableColour = ({ id, name }: ColourElement): ColourReading => ({
  id,
  name,
  verification: "unavailable",
  colour: null,
  isTranslucent: false,
  value: "Not available",
  kind: "unconfirmed",
  source: "",
  path: { references: [] }
});

/** Reads one element of the rendered component, and checks what its source says against it */
export function readColour(
  definition: ColourElement,
  { value: source, note }: ColourSource,
  context: Context
): ColourReading {
  const { target } = definition;
  const { component } = context;
  const report = (problem: Problem) => context.report({ element: definition.id, ...problem });
  const element = findTarget(target, component);
  const colour = element && readTarget(element, target);
  const unavailable = unavailableColour(definition);
  if (colour === null) {
    report({ code: "colour-unavailable", claim: source ?? undefined });
    return unavailable;
  }
  const reading = { ...unavailable, colour, isTranslucent: alphaOf(colour) < 1, value: formatColour(colour) };
  if (source === null) return { ...reading, verification: "unestablished", note };
  if (!followsSource(source, colour, element, target, context)) {
    // Its note described the source, so it cannot be trusted either
    report({ code: "source-contradicted", claim: source, detail: `Shows ${reading.value}.` });
    return { ...reading, verification: "contradicted" };
  }
  const kind = kindOf(source, colour);
  const references = referencesIn(source).map(token => readToken(token, element, { ...context, report }));
  const confirmed = { ...reading, kind, note, verification: references.length > 0 ? "followed" : "matched" } as const;
  // A token is the source itself, so only what is behind it is left to show
  return kind === "token"
    ? { ...confirmed, source: references[0].token, path: references[0] }
    : { ...confirmed, source, path: { expression: kind === "expression" ? source : undefined, references } };
}
