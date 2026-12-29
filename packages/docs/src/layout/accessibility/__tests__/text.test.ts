import { describe, expect, it } from "vitest";
import { describeKey, linksIn, parseText } from "../text";

describe("parseText", () => {
  it("finds code and links in their place", () => {
    expect(parseText("Set `id`, see [the pattern](https://www.w3.org/WAI/).")).toEqual([
      { kind: "text", text: "Set " },
      { kind: "code", text: "id" },
      { kind: "text", text: ", see " },
      { kind: "link", text: "the pattern", href: "https://www.w3.org/WAI/" },
      { kind: "text", text: "." }
    ]);
  });

  it.each(["[a](javascript:alert(1))", "[a](http://example.com)", "[a](/page)", "<b>a</b>", "`unfinished"])(
    "keeps %s as text",
    text => expect(parseText(text)).toEqual([{ kind: "text", text }])
  );

  it("lists links", () => {
    expect(linksIn("[a](https://a.com) and [b](https://b.com)")).toEqual(["https://a.com", "https://b.com"]);
  });
});

describe("describeKey", () => {
  it("names keys that are shown as symbols, and shows others as they are", () => {
    expect(describeKey("ArrowLeft")).toEqual({ label: "←", name: "Left arrow" });
    expect(describeKey(" ")).toEqual({ label: "Space" });
    expect(describeKey("Home")).toEqual({ label: "Home" });
  });
});
