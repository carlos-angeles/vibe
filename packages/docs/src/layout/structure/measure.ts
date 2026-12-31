import { type StructureMeasurement, type StructureTarget } from "./Structure.types";

/** In pixels, relative to the component's top left corner */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** An area to highlight, with the lines that measure it */
export interface Region extends Box {
  radius: number;
  lines: ("width" | "height")[];
}

export interface Reading {
  /** Implementation values in pixels: one, or width and height */
  values: number[];
  regions: Region[];
  /** The token, only when changing it was seen to change the measurement */
  token?: string;
}

/** Browsers lay out in fractions of a pixel, so equal lengths can differ slightly */
const TOLERANCE = 0.1;
const PROBE_CHANGE = 10;

const near = (a: number, b: number) => Math.abs(a - b) < TOLERANCE;
const round = (value: number) => Math.round(value * 20) / 20;
const right = ({ left, width }: Box) => left + width;
const bottom = ({ top, height }: Box) => top + height;

function elementBox(element: Element, component: HTMLElement): Box {
  const origin = component.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  return {
    left: rect.left - origin.left,
    top: rect.top - origin.top,
    width: rect.width,
    height: rect.height
  };
}

/** Whether an element is drawn at its own size and angle. Moving it is fine, because its measured position includes that. */
function isUndistorted(element: Element) {
  const { transform, scale, rotate } = getComputedStyle(element);
  const { a, b, c, d, is2D } = new DOMMatrixReadOnly(transform);
  return is2D && a === 1 && b === 0 && c === 0 && d === 1 && scale === "none" && rotate === "none";
}

/**
 * Pseudo-elements have no box in the DOM, but the browser reports the position and size it used for one that is
 * absolutely positioned. Anything else cannot be located reliably, so it is not measured.
 * Neither is one that a transform draws somewhere else than its layout says.
 */
export function pseudoBox(host: HTMLElement, pseudo: string, component: HTMLElement): Box | null {
  const style = getComputedStyle(host, pseudo);
  const isLocatable =
    !["none", "normal"].includes(style.content) &&
    style.display !== "none" &&
    style.position === "absolute" &&
    [style.transform, style.translate, style.scale, style.rotate].every(value => value === "none") &&
    getComputedStyle(host).position !== "static" &&
    getComputedStyle(host).display !== "inline";
  if (!isLocatable) return null;
  for (let element: Element = host; element !== component; element = element.parentElement) {
    if (!isUndistorted(element)) return null;
  }

  const px = (property: string) => parseFloat(style.getPropertyValue(property));
  const sum = (...properties: string[]) => properties.reduce((total, property) => total + px(property), 0);
  const isBorderBox = style.boxSizing === "border-box";
  const hostBox = elementBox(host, component);
  const box = {
    left: hostBox.left + host.clientLeft + sum("left", "margin-left") - host.scrollLeft,
    top: hostBox.top + host.clientTop + sum("top", "margin-top") - host.scrollTop,
    width: isBorderBox
      ? px("width")
      : sum("width", "padding-left", "padding-right", "border-left-width", "border-right-width"),
    height: isBorderBox
      ? px("height")
      : sum("height", "padding-top", "padding-bottom", "border-top-width", "border-bottom-width")
  };
  return Object.values(box).every(Number.isFinite) ? box : null;
}

function radiusOf(element: Element, pseudo: string | undefined, { width, height }: Box) {
  const value = getComputedStyle(element, pseudo).borderTopLeftRadius;
  const radius = value.includes("%") ? (parseFloat(value) / 100) * width : parseFloat(value);
  return Math.min(radius || 0, width / 2, height / 2);
}

function findTarget({ selector, pseudo }: StructureTarget, component: HTMLElement) {
  const element = component.querySelector<HTMLElement>(selector);
  if (!element) return null;
  const box = pseudo ? pseudoBox(element, pseudo, component) : elementBox(element, component);
  return box && box.width > 0 && box.height > 0 ? { element, box } : null;
}

/** The empty space between an element and the closest sibling on one side of it */
function spaceBeside(
  element: Element,
  box: Box,
  side: "left" | "right" | "top" | "bottom",
  component: HTMLElement
): Region | null {
  const siblings = Array.from(element.parentElement.children)
    .filter(sibling => sibling !== element && getComputedStyle(sibling).position !== "absolute")
    .map(sibling => elementBox(sibling, component))
    .filter(({ width, height }) => width > 0 && height > 0);
  const closest = (distance: (sibling: Box) => number) =>
    Math.min(...siblings.map(distance).filter(value => value > -TOLERANCE));

  const isHorizontal = side === "left" || side === "right";
  const space = {
    left: () => closest(sibling => box.left - right(sibling)),
    right: () => closest(sibling => sibling.left - right(box)),
    top: () => closest(sibling => box.top - bottom(sibling)),
    bottom: () => closest(sibling => sibling.top - bottom(box))
  }[side]();
  if (!Number.isFinite(space)) return null;

  const size = Math.max(space, 0);
  return {
    left: side === "left" ? box.left - size : side === "right" ? right(box) : box.left,
    top: side === "top" ? box.top - size : side === "bottom" ? bottom(box) : box.top,
    width: isHorizontal ? size : box.width,
    height: isHorizontal ? box.height : size,
    radius: 0,
    lines: [isHorizontal ? "width" : "height"]
  };
}

/** The empty space inside an element, between its border and its content, on one side of it */
function paddingAt(element: Element, box: Box, side: "left" | "right" | "top" | "bottom"): Region | null {
  if (!isUndistorted(element)) return null;
  const style = getComputedStyle(element);
  const size = parseFloat(style.getPropertyValue(`padding-${side}`));
  const border = parseFloat(style.getPropertyValue(`border-${side}-width`));
  // An element in a line of text has padding that takes no room above and below it
  if (style.display === "inline" || !Number.isFinite(size) || !Number.isFinite(border)) return null;

  const isHorizontal = side === "left" || side === "right";
  return {
    left: side === "left" ? box.left + border : side === "right" ? right(box) - border - size : box.left,
    top: side === "top" ? box.top + border : side === "bottom" ? bottom(box) - border - size : box.top,
    width: isHorizontal ? size : box.width,
    height: isHorizontal ? box.height : size,
    radius: 0,
    lines: [isHorizontal ? "width" : "height"]
  };
}

function readGeometry(measurement: StructureMeasurement, component: HTMLElement): Reading | null {
  const target = findTarget(measurement.target, component);
  if (!target) return null;
  const { element, box } = target;

  if (measurement.kind === "spacing" || measurement.kind === "padding") {
    const isPadding = measurement.kind === "padding";
    if (isPadding && measurement.target.pseudo) return null;
    const regions = measurement.sides.map(side =>
      isPadding ? paddingAt(element, box, side) : spaceBeside(element, box, side, component)
    );
    if (regions.length === 0 || regions.some(region => !region)) return null;
    const [first, ...others] = regions.map(region => region[region.lines[0]]);
    // One value is only true for all sides when they match
    return others.every(value => near(value, first)) ? { values: [round(first)], regions } : null;
  }

  const region = { ...box, radius: radiusOf(element, measurement.target.pseudo, box) };
  switch (measurement.kind) {
    case "size":
      return {
        values: [round(box.width), round(box.height)],
        regions: [{ ...region, lines: ["width", "height"] }]
      };
    case "diameter": {
      const isCircle = near(box.width, box.height) && near(region.radius, box.width / 2);
      return isCircle ? { values: [round(box.width)], regions: [{ ...region, lines: ["width"] }] } : null;
    }
    default:
      return { values: [round(box[measurement.kind])], regions: [{ ...region, lines: [measurement.kind] }] };
  }
}

/**
 * Equal values do not prove that a component uses a token. This changes the token for a moment, before the browser
 * paints, and checks that the measurement changes with it.
 */
function followsToken(
  measurement: StructureMeasurement,
  token: string,
  value: number,
  component: HTMLElement,
  probe: HTMLElement
) {
  const declared = parseFloat(getComputedStyle(component).getPropertyValue(token));
  if (!near(declared, value)) return false;
  probe.dataset.probing = "";
  probe.style.setProperty(token, `${value + PROBE_CHANGE}px`);
  const changed = readGeometry(measurement, component);
  probe.style.removeProperty(token);
  // Applies the original value while transitions are still off, so that nothing animates back
  readGeometry(measurement, component);
  delete probe.dataset.probing;
  return changed !== null && near(changed.values[0], value + PROBE_CHANGE);
}

/**
 * Measures the rendered component. Returns null when the measurement cannot be made reliably.
 * `probe` is an ancestor of the component on which tokens can be changed.
 */
export function readMeasurement(
  measurement: StructureMeasurement,
  variantId: string,
  component: HTMLElement,
  probe: HTMLElement
): Reading | null {
  const reading = readGeometry(measurement, component);
  const token = measurement.kind === "size" ? undefined : measurement.tokens?.[variantId];
  if (!reading || !token) return reading;
  return followsToken(measurement, token, reading.values[0], component, probe) ? { ...reading, token } : reading;
}
