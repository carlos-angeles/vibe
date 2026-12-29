import { describe, expect, it } from "vitest";
import { type ColourDimension } from "../Colours.types";
import { applies, resolveSelection } from "../selection";

const dimension = (id: string, ...options: string[]): ColourDimension => ({
  id,
  name: id,
  options: options.map(option => ({ id: option, name: option }))
});
const kind = dimension("kind", "filled", "outlined", "plain");
const color = dimension("color", "blue", "green", "red");

describe("applies", () => {
  const properties = { kind: "outlined", color: "green" };

  it("holds when every dimension it lists has one of its options", () => {
    expect(applies({ kind: ["outlined", "plain"], color: ["green"] }, properties)).toBe(true);
    expect(applies({ kind: ["outlined"], color: ["red"] }, properties)).toBe(false);
  });

  it("ignores dimensions it leaves out", () => {
    expect(applies({ color: ["green"] }, properties)).toBe(true);
    expect(applies(undefined, properties)).toBe(true);
  });

  it("does not hold for a dimension that does not exist", () => {
    expect(applies({ size: ["small"] }, properties)).toBe(false);
  });
});

describe("resolveSelection", () => {
  it("starts with the first options, and has none without dimensions", () => {
    expect(resolveSelection([kind, color], [], {}).properties).toEqual({ kind: "filled", color: "blue" });
    expect(resolveSelection([], [], {}).properties).toEqual({});
  });

  it("keeps the other dimensions when one is chosen", () => {
    expect(resolveSelection([kind, color], [], { color: "red" }).properties).toEqual({ kind: "filled", color: "red" });
    expect(resolveSelection([kind, color], [], { color: "red", kind: "plain" }).properties).toEqual({
      kind: "plain",
      color: "red"
    });
  });

  it("falls back in later dimensions only, and says which options are supported", () => {
    const unsupported = [{ kind: ["plain"], color: ["blue", "red"] }];
    const { properties, supported } = resolveSelection([kind, color], unsupported, { kind: "plain", color: "red" });
    expect(properties).toEqual({ kind: "plain", color: "green" });
    expect(supported).toEqual({ kind: ["filled", "outlined", "plain"], color: ["green"] });
  });

  it("does not offer an option that no combination supports", () => {
    const { supported, properties } = resolveSelection([kind, color], [{ kind: ["filled"] }], { kind: "filled" });
    expect(supported.kind).toEqual(["outlined", "plain"]);
    expect(properties.kind).toBe("outlined");
  });
});
