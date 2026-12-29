// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  nameOf,
  NO_NAME,
  observe,
  OUTSIDE_EXAMPLE,
  readDuplicateIds,
  readRelationships,
  roleOf,
  stateOf
} from "../observe";

function render(html: string) {
  document.body.innerHTML = `<div id="preview">${html}</div>`;
  return document.getElementById("preview");
}
const first = (html: string) => render(html).firstElementChild;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("nameOf", () => {
  it.each([
    [
      "aria-labelledby",
      `<button aria-labelledby="a b" aria-label="No">No</button><i id="a">Save</i><i id="b">all</i>`,
      "Save all"
    ],
    ["aria-label", `<button aria-label="Save">No</button>`, "Save"],
    ["label", `<label><div>Off</div><input type="checkbox" role="switch"><div>On</div></label>`, "Off On"],
    [
      "content",
      `<div role="tab"> Main <b>Table</b><i aria-hidden="true">x</i><i style="display:none">y</i></div>`,
      "Main Table"
    ],
    ["title", `<div title="Hint">Text</div>`, "Hint"]
  ])("reads it from %s", (from, html, name) => {
    const preview = render(html);
    expect(nameOf(preview.querySelector("input") ?? preview.firstElementChild)).toEqual({ name, from });
  });

  it("does not take content for a name where the role does not allow it", () => {
    expect(nameOf(first(`<div role="tabpanel">Content</div>`)).name).toBe("");
  });

  it("falls through references and labels that are empty", () => {
    expect(nameOf(first(`<button aria-labelledby="missing" aria-label=" ">Save</button>`)).from).toBe("content");
  });
});

describe("roleOf and stateOf", () => {
  it("prefers an explicit role, and does not guess an unknown one", () => {
    expect(roleOf(first(`<input type="checkbox" role="switch">`))).toBe("switch");
    expect(roleOf(first(`<input type="checkbox">`))).toBe("checkbox");
    expect(roleOf(first(`<div></div>`))).toBeNull();
  });

  it.each([
    [`<input type="checkbox" role="switch" checked>`, "On"],
    [`<input type="checkbox" role="switch" disabled>`, "Off, disabled"],
    [`<input type="checkbox" aria-checked="true">`, "Not checked"],
    [`<div role="checkbox" aria-checked="mixed"></div>`, "Partly checked"],
    [`<div role="tab" aria-selected="false" aria-disabled="true"></div>`, "Not selected, disabled"],
    [`<button aria-expanded="true"></button>`, "Expanded"],
    [`<button></button>`, "Enabled"],
    [`<div role="status"></div>`, null]
  ])("reads the state of %s", (html, state) => expect(stateOf(first(html))).toBe(state));
});

describe("observe", () => {
  it("tells a missing element from a missing name", () => {
    const preview = render(`<button></button>`);
    expect(observe(preview, { kind: "name", selector: "a" })).toEqual({ value: null, limitation: "target-missing" });
    expect(observe(preview, { kind: "name", selector: "button" }).value).toBe(NO_NAME);
  });

  it("uses the first match that is rendered", () => {
    const preview = render(`<div style="display:none"><button>One</button></div><button>Two</button>`);
    expect(observe(preview, { kind: "name", selector: "button" }).value).toBe("Two");
  });

  it.each(["display:none", "visibility:hidden"])("does not read a panel hidden with %s", style => {
    const preview = render(
      `<i role="tab" aria-controls="p">Chart</i><div style="${style}"><div role="tabpanel" id="p">Content</div></div>`
    );
    (["name", "role", "state", "tab-stops", "controller"] as const).forEach(kind =>
      expect(observe(preview, { kind, selector: "[role='tabpanel']" })).toEqual({
        value: null,
        limitation: "target-hidden"
      })
    );
  });

  it("reads a control that is only hidden from view", () => {
    const preview = render(
      `<label>On<input type="checkbox" role="switch" checked
        style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);opacity:0"></label>`
    );
    expect(observe(preview, { kind: "state", selector: "[role='switch']" })).toEqual({ value: "On" });
    expect(observe(preview, { kind: "tab-stops", selector: "[role='switch']" })).toEqual({ value: "One tab stop" });
  });

  it("says so when an element does not have what is asked", () => {
    const preview = render(`<div role="tabpanel">Content</div>`);
    expect(observe(preview, { kind: "controller", selector: "[role='tabpanel']" })).toEqual({
      value: null,
      limitation: "not-determined"
    });
  });

  it("counts tab stops", () => {
    const stops = (html: string) => observe(render(`<div>${html}</div>`), { kind: "tab-stops", selector: "div" }).value;
    expect(stops(`<button></button><button tabindex="-1"></button>`)).toBe("One tab stop");
    expect(stops(`<button></button><i tabindex="0"></i>`)).toBe("2 tab stops");
    expect(stops(`<button disabled></button>`)).toBe("Skipped");
  });

  it("only reports focus inside the preview", () => {
    const preview = render(`<button>Inside</button>`);
    expect(observe(preview, { kind: "focus" }).value).toBe(OUTSIDE_EXAMPLE);
    preview.querySelector("button").focus();
    expect(observe(preview, { kind: "focus" })).toEqual({ value: "Inside", from: "content" });
  });
});

describe("relationships", () => {
  it("lists references, and says which ones lead nowhere", () => {
    const preview = render(`<i role="tab" id="t" aria-controls="p q"></i><i id="p"></i>`);
    expect(readRelationships(preview)).toEqual([
      { attribute: "aria-controls", from: "t", to: "p", isResolved: true },
      { attribute: "aria-controls", from: "t", to: "q", isResolved: false }
    ]);
  });

  it("finds ids that are also used outside the preview", () => {
    const preview = render(`<i id="a"></i><i id="b"></i>`);
    expect(readDuplicateIds(preview)).toEqual([]);
    document.body.insertAdjacentHTML("beforeend", `<i id="a"></i>`);
    expect(readDuplicateIds(preview)).toEqual(["a"]);
  });
});
