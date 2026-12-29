import { type ReactNode } from "react";

/** One way in which the component varies independently of the others, for example its kind */
export interface ColourDimension {
  /** Names it in conditions and in `renderPreview`, for example the prop that sets it */
  id: string;
  name: string;
  /** The first one is selected at the start */
  options: { id: string; name: string }[];
}

/**
 * The options that something applies to, by dimension id. It holds when every dimension listed has one of its options
 * selected, for example `{ kind: ["secondary", "tertiary"], color: ["brand"] }`.
 */
export type ColourCondition = Record<string, string[]>;

export interface ColourState {
  id: string;
  name: string;
  /**
   * Holds the component in a state that otherwise needs a pointer or keyboard, using its own styles.
   * Leave it out for states that come from props, and set those in `renderPreview`.
   */
  simulate?: {
    interaction: "hover" | "keyboard-focus";
    /** Finds the element that is hovered or focused. The component's root when left out. */
    selector?: string;
  };
  /** The combinations that have this state. All of them when left out. */
  when?: ColourCondition;
  /** One sentence, shown while the state is selected, for what the colours alone do not explain */
  note?: string;
}

/** One place where a rendered element shows a colour */
export interface ColourTarget {
  /** Finds the element inside the rendered component. The component's root when left out. */
  selector?: string;
  pseudo?: "::before" | "::after";
  property: "background-color" | "color" | "border-color" | "outline-color" | "fill" | "stroke" | "box-shadow";
  /** Which shadow to read, counted from 0 in the order they are written. Only for `box-shadow`. */
  shadow?: number;
}

/** What the source says sets a colour */
export interface ColourSource {
  /**
   * The value as written in the component's styles: `var(--token)`, a literal, `transparent`, or an expression that
   * uses tokens. Null when the source could not be established. The colour is then shown without one.
   */
  value: string | null;
  /** The combinations and states it applies to. All of them when left out. */
  when?: ColourCondition;
  states?: string[];
  /** One short sentence, only when the row would otherwise be misread */
  note?: string;
}

export interface ColourElement {
  id: string;
  name: string;
  target: ColourTarget;
  /** At most one may apply to each combination and state. When none does, the element is not listed there. */
  sources: ColourSource[];
}

export interface TokenDeclaration {
  /** The selector of the rule that declares it, for example ".dark-app-theme" */
  selector: string;
  /** The value as written there */
  value: string;
}

export interface ColourToken {
  /** What the design system calls this kind of token, for example "Semantic". Only when its source says so. */
  layer?: string;
  /** In order of precedence: the last one whose selector matches applies */
  declarations: TokenDeclaration[];
}

export interface ColourTheme {
  id: string;
  name: string;
  /** Applies the theme to everything inside the element that has it */
  className: string;
}

/**
 * Says where colours come from, never what they look like: values are read from the rendered component, and every
 * source and reference is checked against it. Apart from `renderPreview` this is plain data, so that it can be
 * generated and checked without running it.
 */
export interface ColoursProps {
  /** Names the component in accessible labels, for example "Button" */
  componentName: string;
  /** Leave out when there is only one appearance. Selecting one keeps the others, and earlier ones take precedence. */
  dimensions?: ColourDimension[];
  /** Combinations that the component does not support, only when its source says so */
  unsupported?: ColourCondition[];
  /** The first one is selected at the start. Leave out when there is only one state. */
  states?: ColourState[];
  elements: ColourElement[];
  /** The tokens that refer to other tokens, by name. Without an entry, only a token's final value is shown. */
  tokens?: Record<string, ColourToken>;
  /** Starts with the theme of the page. Leave out when there is only one. */
  themes?: ColourTheme[];
  /** Renders the component. `id` is unique on the page: use it, or start with it, for any id the component needs. */
  renderPreview: (selection: { properties: Record<string, string>; state?: string; id: string }) => ReactNode;
}
