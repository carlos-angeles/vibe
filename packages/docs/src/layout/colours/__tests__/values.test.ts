import { describe, expect, it } from "vitest";
import { withSimulation } from "../simulate";
import { alphaOf, changedValue, formatColour, isAlias, referencesIn, shadowColour } from "../values";

describe("formatColour", () => {
  it.each([
    ["rgb(0, 115, 234)", "#0073EA"],
    ["rgba(103, 104, 121, 0.1)", "#676879 10%"],
    ["rgba(1, 2, 3, 0.125)", "#010203 12.5%"],
    ["rgba(0, 0, 0, 0)", "Transparent"],
    ["color(srgb 0.219608 0.176471 0 / 0.08)", "#382D00 8%"]
  ])("writes %s as %s", (computed, expected) => expect(formatColour(computed)).toBe(expected));

  it("keeps a colour that hex cannot express", () => {
    expect(formatColour("color(display-p3 1 0 0)")).toBe("color(display-p3 1 0 0)");
    expect(formatColour("oklch(0.7 0.1 200)")).toBe("oklch(0.7 0.1 200)");
  });

  it("tells transparency from opacity", () => {
    expect(alphaOf("rgba(0, 0, 0, 0)")).toBe(0);
    expect(alphaOf("rgb(0, 0, 0)")).toBe(1);
  });
});

describe("references", () => {
  it("only treats a value that is nothing but a token as an alias", () => {
    expect(isAlias("var(--a)")).toBe(true);
    expect(isAlias("rgba(1, 2, 3, var(--a))")).toBe(false);
    expect(isAlias("var(--a, #fff)")).toBe(false);
    expect(isAlias("var(--a) var(--b)")).toBe(false);
  });

  it("finds every token of an expression once", () => {
    expect(referencesIn("color-mix(in srgb, var(--a) 8%, var( --b ))")).toEqual(["--a", "--b"]);
    expect(referencesIn("var(--a, var(--b)) var(--a)")).toEqual(["--a", "--b"]);
    expect(referencesIn("#fff")).toEqual([]);
  });
});

describe("shadowColour", () => {
  const shadows = "rgba(0, 132, 255, 0.5) 0px 0px 0px 3px, rgb(0, 96, 185) 0px 0px 0px 1px inset";

  it("reads each shadow in order", () => {
    expect(shadowColour(shadows, 0)).toBe("rgba(0, 132, 255, 0.5)");
    expect(shadowColour(shadows, 1)).toBe("rgb(0, 96, 185)");
  });

  it("returns null for a shadow that does not exist", () => {
    expect(shadowColour(shadows, 2)).toBeNull();
    expect(shadowColour("none", 0)).toBeNull();
  });
});

describe("changedValue", () => {
  it.each(["0.38", "1", "100%", "204, 229, 255"])("differs from %s", value =>
    expect(changedValue(value, false)).not.toBe(value)
  );
});

describe("withSimulation", () => {
  it("replaces interactions, also inside other pseudo-classes", () => {
    expect(withSimulation(".a:hover:not(.b)")).toBe('.a[data-simulate~="hover"]:not(.b)');
    expect(withSimulation(".a:not(:hover)")).toBe('.a:not([data-simulate~="hover"])');
    expect(withSimulation(".a:focus-visible, .a:focus")).toBe(
      '.a[data-simulate~="focus-visible"], .a[data-simulate~="focus"]'
    );
  });

  it("leaves class names and other pseudo-classes alone", () => {
    [".hover\\:hover", ".focus", ".a:active", ".a:disabled"].forEach(selector =>
      expect(withSimulation(selector)).toBe(selector)
    );
  });
});
