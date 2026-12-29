// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { reveal } from "../reveal";

const element = (left: number, right: number, sizes = {}) =>
  Object.defineProperties(
    Object.assign(document.createElement("div"), { getBoundingClientRect: () => ({ left, right }) as DOMRect }),
    Object.fromEntries(Object.entries(sizes).map(([name, value]) => [name, { value }]))
  );

describe("reveal", () => {
  const scrollFor = (left: number, right: number, scrollWidth = 400) => {
    const container = element(100, 300, { scrollWidth, clientWidth: 200 });
    container.scrollLeft = 50;
    reveal(element(left, right), container);
    return container.scrollLeft;
  };

  it("scrolls just far enough to either side", () => {
    expect(scrollFor(250, 340)).toBe(94);
    expect(scrollFor(80, 150)).toBe(26);
  });

  it("stays where it is for an element in view, or when everything fits", () => {
    expect(scrollFor(120, 200)).toBe(50);
    expect(scrollFor(250, 340, 200)).toBe(50);
  });

  it("shows the start of an element that is too wide", () => {
    expect(scrollFor(150, 500)).toBe(96);
  });
});
