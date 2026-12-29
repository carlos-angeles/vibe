import { pseudoBox } from "../structure/measure";
import { type AnatomyPart } from "./Anatomy";
import { type Bounds } from "./connectors";

export interface Located {
  /** In viewport coordinates */
  bounds: Bounds;
  /** The element to watch for changes */
  element: Element;
  /** The part is drawn on top of its host, so only a line that ends inside it can tell the two apart */
  endsInside: boolean;
}

/** `reason` is only there when it adds something to "not found" */
export type TargetResult = Located | { reason?: string };

/** Text that is no larger than this is only there for screen readers */
const HIDDEN_SIZE = 1;

const normalize = (text: string) => text.replace(/\s+/g, " ").trim();

/** The part of an area that is not cut off by the elements around it, up to the component's wrapper */
function clip({ left, right, top, bottom }: Bounds, from: Element, component: HTMLElement): Bounds {
  const visible = { left, right, top, bottom };
  for (let element = from; element !== component; element = element.parentElement) {
    const { overflowX, overflowY, display } = getComputedStyle(element);
    if (display === "inline" || display === "contents") continue;
    const rect = element.getBoundingClientRect();
    if (overflowX !== "visible") {
      visible.left = Math.max(visible.left, rect.left);
      visible.right = Math.min(visible.right, rect.right);
    }
    if (overflowY !== "visible") {
      visible.top = Math.max(visible.top, rect.top);
      visible.bottom = Math.min(visible.bottom, rect.bottom);
    }
  }
  return visible;
}

const isVisible = ({ left, right, top, bottom }: Bounds) => right - left > HIDDEN_SIZE && bottom - top > HIDDEN_SIZE;

/** Only looks inside the component, so that a page that fades in does not hide its parts */
function isShown(element: Element, component: HTMLElement) {
  if (getComputedStyle(element).visibility !== "visible") return false;
  for (let current = element; current !== component; current = current.parentElement) {
    if (getComputedStyle(current).opacity === "0") return false;
  }
  return true;
}

/** Text nodes that follow each other directly, which is how React renders `{count} items` */
interface TextRun {
  nodes: Node[];
  parent: Element;
  /** The closest element that starts a new line of text */
  block: Element;
  bounds: Bounds;
}

function visibleText(component: HTMLElement): TextRun[] {
  const groups: Node[][] = [];
  const walker = document.createTreeWalker(component, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const current = groups[groups.length - 1];
    if (current && current[current.length - 1] === node.previousSibling) current.push(node);
    else groups.push([node]);
  }

  return groups.flatMap(nodes => {
    const parent = nodes[0].parentElement;
    if (!nodes.some(node => normalize(node.textContent)) || !isShown(parent, component)) return [];
    const range = document.createRange();
    range.setStartBefore(nodes[0]);
    range.setEndAfter(nodes[nodes.length - 1]);
    const bounds = clip(range.getBoundingClientRect(), parent, component);
    if (!isVisible(bounds)) return [];
    let block = parent;
    while (block !== component && /^(inline|contents)/.test(getComputedStyle(block).display))
      block = block.parentElement;
    return [{ nodes, parent, block, bounds }];
  });
}

/** Reads runs as people see them: words in separate blocks do not join */
const textOf = (runs: TextRun[]) =>
  normalize(
    runs
      .map(({ nodes, block }, i) => {
        const separator = i > 0 && runs[i - 1].block !== block ? " " : "";
        return separator + nodes.map(node => node.textContent).join("");
      })
      .join("")
  );

/**
 * Finds the one place where the whole visible text equals `text`. Wrappers around the same text count as one place.
 * Measures the text itself, because the element around it may be much wider.
 */
function locateText(text: string, scopes: Element[], component: HTMLElement): TargetResult {
  const wanted = normalize(text);
  const runs = visibleText(component).filter(({ parent }) => scopes.some(scope => scope.contains(parent)));

  // Every place text can be: a run on its own, or everything inside one of the elements around it
  const places = new Map<TextRun | Element, TextRun[]>();
  runs.forEach(run => {
    places.set(run, [run]);
    for (let element = run.parent; element; element = element.parentElement) {
      if (!scopes.some(scope => scope.contains(element))) break;
      places.set(element, [...(places.get(element) ?? []), run]);
    }
  });
  const matches = Array.from(places.values()).filter(place => textOf(place) === wanted);
  // Wrappers hold exactly the same runs as what they wrap
  const distinct = new Map(matches.map(place => [place[0], place]));

  if (distinct.size === 0) return { reason: `no visible text “${wanted}”` };
  if (distinct.size > 1) return { reason: `the text “${wanted}” appears ${distinct.size} times` };
  const [place] = Array.from(distinct.values());
  return {
    element: place[0].parent,
    endsInside: false,
    bounds: {
      left: Math.min(...place.map(({ bounds }) => bounds.left)),
      right: Math.max(...place.map(({ bounds }) => bounds.right)),
      top: Math.min(...place.map(({ bounds }) => bounds.top)),
      bottom: Math.max(...place.map(({ bounds }) => bounds.bottom))
    }
  };
}

function locatePseudo(pseudo: string, hosts: Element[], component: HTMLElement): TargetResult {
  if (hosts.length === 0) return {};
  if (hosts.length > 1) return { reason: `${hosts.length} elements could have this ${pseudo}` };
  const [host] = hosts;
  const { visibility, opacity } = getComputedStyle(host, pseudo);
  const isDrawn = isShown(host, component) && visibility === "visible" && opacity !== "0";
  const box = isDrawn ? pseudoBox(host as HTMLElement, pseudo, component) : null;
  const origin = component.getBoundingClientRect();
  const bounds = box && {
    left: origin.left + box.left,
    right: origin.left + box.left + box.width,
    top: origin.top + box.top,
    bottom: origin.top + box.top + box.height
  };
  const visible = bounds && clip(bounds, host, component);
  // Never falls back to the host, which would put the marker on a different part
  if (!visible || !isVisible(visible)) return { reason: `its ${pseudo} cannot be located reliably` };
  const rect = host.getBoundingClientRect();
  const isOnHost =
    visible.left < rect.right && visible.right > rect.left && visible.top < rect.bottom && visible.bottom > rect.top;
  return { element: host, bounds: visible, endsInside: isOnHost };
}

/** Finds where a part is drawn, or says why that cannot be known. */
export function locatePart({ id, selector, text, pseudo }: AnatomyPart, component: HTMLElement): TargetResult {
  if (text !== undefined && pseudo) return { reason: "use either text or pseudo" };
  if (text !== undefined) {
    return locateText(text, selector ? Array.from(component.querySelectorAll(selector)) : [component], component);
  }
  const elements = component.querySelectorAll(selector ?? `[data-part="${id}"]`);
  if (pseudo) return locatePseudo(pseudo, Array.from(elements), component);
  const [element] = Array.from(elements);
  // An element that is not rendered has no position to point at
  if (!element || element.getClientRects().length === 0) return {};
  return { element, bounds: element.getBoundingClientRect(), endsInside: false };
}
