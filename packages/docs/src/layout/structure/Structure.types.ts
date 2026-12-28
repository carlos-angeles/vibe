import { type ReactNode } from "react";

export interface StructureVariant {
  id: string;
  name: string;
}

export interface StructureTarget {
  /** Finds the element inside the rendered component */
  selector: string;
  /** Measures a pseudo-element of that element. It has to be absolutely positioned. */
  pseudo?: "::before" | "::after";
}

interface MeasurementBase {
  id: string;
  name: string;
  target: StructureTarget;
}

interface SingleValue {
  /** The token that sets this value, by variant id. Shown only when the rendered component follows it. */
  tokens?: Record<string, string>;
}

/** The space between the target and the elements next to it. All sides must be equal. */
export interface SpacingMeasurement extends MeasurementBase, SingleValue {
  kind: "spacing";
  sides: ("left" | "right" | "top" | "bottom")[];
}

/** One length of the target. A diameter is only measured on a circle. */
export interface LengthMeasurement extends MeasurementBase, SingleValue {
  kind: "width" | "height" | "diameter";
}

/** The width and height of the target */
export interface SizeMeasurement extends MeasurementBase {
  kind: "size";
}

/**
 * Says what to measure, never the result: values are read from the rendered component.
 * Plain data, so that it can be generated and checked without running it.
 */
export type StructureMeasurement = SpacingMeasurement | LengthMeasurement | SizeMeasurement;

export interface StructureProps {
  /** Names the component in accessible labels, for example "Toggle" */
  componentName: string;
  /** What the variants differ by, for example "size" */
  variantLabel: string;
  /** The first one is selected at the start */
  variants: StructureVariant[];
  /** The first one is active at the start */
  measurements: StructureMeasurement[];
  /** Renders the component to measure. All variants are on the page together, so any `id` must differ between them. */
  renderVariant: (variantId: string) => ReactNode;
}
