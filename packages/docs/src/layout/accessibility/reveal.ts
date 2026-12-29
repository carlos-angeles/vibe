/** Room for a focus ring */
const MARGIN = 4;

/**
 * Scrolls a container sideways until an element inside it is in view, and nothing else on the page. Browsers leave an
 * element where it is when it gets focus while part of it is already in view.
 */
export function reveal(element: Element, container: Element) {
  if (container.scrollWidth <= container.clientWidth) return;
  const box = element.getBoundingClientRect();
  const view = container.getBoundingClientRect();
  const before = box.left - MARGIN - view.left;
  const after = box.right + MARGIN - view.right;
  // The start matters most when the element is wider than the container
  if (before < 0) container.scrollLeft += before;
  else if (after > 0) container.scrollLeft += Math.min(after, before);
}

/** Only for the keyboard: moving the element while a pointer is pressed on it would make the click miss */
export function revealKeyboardFocus({ target, currentTarget }: Event) {
  const container = currentTarget as Element;
  if (container.scrollWidth <= container.clientWidth) return;
  if ((target as Element).matches(":focus-visible")) reveal(target as Element, container);
}
