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

  it("separates words that an empty box is between", () => {
    expect(nameOf(first(`<button>A<div></div>B</button>`)).name).toBe("A B");
  });

  // The names are what Chrome's accessibility tree has for the same HTML
  describe("with titles inside the element", () => {
    const alert = `<i role="alert" title="loading"></i>`;

    it.each([
      ["the title of a nested role", `<button><b>${alert}<i aria-hidden="true">Save</i></b></button>`, "loading"],
      ["it in a tab", `<div role="tab">${alert}</div>`, "loading"],
      ["it beside text, as a separate word", `<button>${alert}Save</button>`, "loading Save"],
      ["it when the content is hidden", `<button><i role="alert" title="a"><b hidden>x</b></i></button>`, "a"],
      ["it between text", `<button>A${alert}B<b aria-label="C"></b>D</button>`, "A loading B C D"],
      ["an image without alt", `<button><img title="Hint"></button>`, "Hint"],
      ["an element that can be focused", `<button><i tabindex="-1" title="Hint"></i></button>`, "Hint"]
    ])("uses %s", (_, html, name) => expect(nameOf(first(html))).toEqual({ name, from: "content" }));

    it.each([
      ["plain element", `<button><span title="Hint"></span></button>`],
      ["presentational element", `<button><i role="presentation" title="Hint"></i></button>`],
      ["role that cannot have a name", `<button><i role="code" title="Hint"></i></button>`],
      ["decorative image", `<button><img alt="" title="Hint"></button>`],
      ["presentational image", `<button><img role="none" alt="Alt" title="Hint"></button>`],
      ["blank title", `<button><i role="alert" title=" "></i></button>`],
      ["aria-hidden element", `<button><i role="alert" title="Hint" aria-hidden="true"></i></button>`],
      ["child of an aria-hidden element", `<button><b aria-hidden="true">${alert}</b></button>`],
      ["element that is not displayed", `<button><i role="alert" title="Hint" style="display:none"></i></button>`],
      ["invisible element", `<button><i role="alert" title="Hint" style="visibility:hidden"></i></button>`],
      ["role that content does not name", `<div role="tabpanel">${alert}</div>`]
    ])("does not use a %s", (_, html) => expect(nameOf(first(html)).name).toBe(""));

    it.each([
      ["aria-label", `<button aria-label="Save">${alert}</button>`, "Save"],
      ["aria-labelledby", `<button aria-labelledby="a" aria-label="No">${alert}</button><i id="a">Save</i>`, "Save"],
      ["content", `<button title="Own">Save</button>`, "Save"],
      ["content", `<button title="Own">${alert}</button>`, "loading"],
      ["title", `<button title="Own"><i title="Hint"></i></button>`, "Own"]
    ])("prefers %s", (from, html, name) => expect(nameOf(first(html))).toEqual({ name, from }));

    it.each([
      ["text to its title", `<button><i title="Hint">Save</i></button>`, "Save"],
      ["text to the title of a named role", `<button><i role="link" title="Hint">Save</i></button>`, "Save"],
      ["the title of a role that content does not name", `<button><i role="alert" title="Hint">x</i></button>`, "Hint"],
      ["a nested aria-label", `<button><i role="alert" aria-label="Save" title="Hint"></i></button>`, "Save"],
      [
        "a nested aria-labelledby",
        `<button><i aria-labelledby="a" aria-label="No" title="Hint"></i></button><i id="a">Save</i>`,
        "Save"
      ]
    ])("prefers %s", (_, html, name) => expect(nameOf(first(html)).name).toBe(name));

    it.each([
      [`<i id="a" title="Hint"></i>`, "Hint"],
      [`<i id="a" title="Hint" hidden></i>`, "Hint"],
      [`<i id="a"><b title="Hint"></b></i>`, "Hint"],
      [`<i id="a" title="Hint">Save</i>`, "Save"],
      [`<i id="a"><b role="alert" title="Hint">Save</b></i>`, "Save"],
      [`<img id="a" alt="Alt">`, "Alt"]
    ])("reads any title that aria-labelledby leads to in %s", (html, name) =>
      expect(nameOf(first(`<button aria-labelledby="a"></button>${html}`)).name).toBe(name)
    );

    it("reads titles inside a label", () => {
      const preview = render(`<label>${alert}<i title="Hint"></i><input type="checkbox"></label>`);
      expect(nameOf(preview.querySelector("input"))).toEqual({ name: "loading", from: "label" });
    });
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
