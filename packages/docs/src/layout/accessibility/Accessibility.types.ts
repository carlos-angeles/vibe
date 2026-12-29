import { type ReactNode } from "react";
import { type ColourCondition } from "../colours/Colours.types";

/**
 * Text that can contain `code` between backticks and [links](https://example.com). Only https links become links.
 */
export type AccessibilityText = string;

/**
 * When something is shown: every id listed has one of its values. An id is that of a control, with its option ids as
 * values, or that of an observed property, with the values it can show, for example `{ state: ["On"] }`.
 */
export type AccessibilityCondition = ColourCondition;

/** What a statement rests on. Not shown, so the text has to make it clear as well. */
export type AccessibilityBasis =
  /** The component's source */
  | "implementation"
  /** Seen in the rendered component */
  | "observed"
  /** What should happen, without having been seen */
  | "expected"
  /** A normative requirement of a technical standard, such as WCAG */
  | "requirement"
  /** A law or regulation */
  | "obligation"
  /** Advice that is not required, such as an ARIA Authoring Practices pattern */
  | "recommendation"
  /** The design system's own guidance */
  | "guidance";

/** A prop or a situation that changes what the example shows, for example whether it is disabled */
export interface AccessibilityControl {
  /** Names it in conditions and in `renderPreview` */
  id: string;
  name: string;
  /** The first one is selected at the start */
  options: { id: string; name: string }[];
  /** Refers to other controls. Always shown when left out. */
  when?: AccessibilityCondition;
}

export type AccessibilityObservation =
  | {
      /**
       * - `name`: its accessible name
       * - `role`: its role
       * - `state`: its state, for example "On, disabled"
       * - `tab-stops`: how many stops it and its content have in the page's Tab sequence
       * - `controller`: the name of the element that refers to it with `aria-controls`
       */
      kind: "name" | "role" | "state" | "tab-stops" | "controller";
      /** Finds the element inside the preview. The first one that is rendered is used, and hidden ones never are. */
      selector: string;
    }
  /** The name of the element inside the preview that has focus */
  | { kind: "focus" };

interface PropertyBase {
  /** Names it in conditions and in `hint`. Can repeat when conditions make sure that only one is shown. */
  id: string;
  name: string;
  /** Who provides it. When no property has a source, they are shown side by side, without a table. */
  source?: { by: "consumer" | "component" | "browser"; text: AccessibilityText };
  /** Refers to controls only */
  when?: AccessibilityCondition;
}

/** Read from the preview, again whenever it changes */
export interface ObservedProperty extends PropertyBase {
  observe: AccessibilityObservation;
  /**
   * What the documentation relies on. It is not shown: when the preview differs, the report lists it as a problem.
   */
  expected?: string;
}

/** For components without a preview. Nothing checks it against the component. */
export interface StatedProperty extends PropertyBase {
  value: AccessibilityText;
}

export type AccessibilityProperty = ObservedProperty | StatedProperty;

export interface AccessibilityStatement {
  text: AccessibilityText;
  basis?: AccessibilityBasis;
  when?: AccessibilityCondition;
}

export interface AccessibilityCommand {
  /**
   * Keys that do the same, by their `KeyboardEvent.key` name, for example `["ArrowLeft", "ArrowRight"]`.
   * Keys that are pressed together are joined: "Shift+Tab".
   */
  keys: string[];
  action: AccessibilityText;
  basis?: AccessibilityBasis;
  when?: AccessibilityCondition;
}

export interface AccessibilityQuestion {
  id: string;
  question: AccessibilityText;
  /** One paragraph each. The question is only shown while at least one of them is. */
  answer: AccessibilityStatement[];
  /** Below the example, or after everything else, which suits standards. "example" when left out. */
  placement?: "example" | "end";
}

/**
 * The selected option of every control and what every observed property shows, by id. A property that could not be
 * read has no value.
 */
export type AccessibilityValues = Record<string, string>;

/**
 * Explains how a component is accessible, next to a working example of it. Everything apart from `renderPreview` and
 * `hint` is plain data, so that it can be generated and checked without running it. Parts that are left out are not
 * shown, and a component without an interactive example needs no preview.
 */
export interface AccessibilityProps {
  /** Names the component in accessible labels, for example "Toggle" */
  componentName: string;
  introduction?: AccessibilityText;
  /** The heading of the example or the properties, for example "Switch behaviour" */
  title?: string;
  controls?: AccessibilityControl[];
  /**
   * Renders the component, which readers can use. `id` is unique on the page: use it, or start with it, for any id the
   * component needs. Controls change the props of the same instance, so it keeps its own state.
   */
  renderPreview?: (example: { controls: Record<string, string>; id: string }) => ReactNode;
  /** One sentence below the example, for what to try next */
  hint?: (values: AccessibilityValues) => AccessibilityText;
  properties?: AccessibilityProperty[];
  /** What the application has to provide, when the introduction and the properties do not say it */
  responsibilities?: AccessibilityStatement[];
  keyboard?: { commands?: AccessibilityCommand[]; notes?: AccessibilityStatement[] };
  questions?: AccessibilityQuestion[];
}
