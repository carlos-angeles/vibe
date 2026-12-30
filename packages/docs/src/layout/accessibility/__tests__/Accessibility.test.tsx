// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { Button, Toggle } from "@vibe/core";
import Accessibility, { type AccessibilityReport } from "../Accessibility";
import { attentionBoxAccessibility, buttonAccessibility, tabsAccessibility, toggleAccessibility } from "./fixtures";

const reports = (): AccessibilityReport[] =>
  Array.from(document.querySelectorAll("script[data-accessibility-report]")).map(({ textContent }) =>
    JSON.parse(textContent)
  );
const property = (id: string, container: Element = document.body) =>
  container.querySelector(`[data-property="${id}"] :is(td, dd)`).textContent;
const button = (name: string) => screen.getByRole("button", { name });

// It does not load in Node, and the examples do not depend on it
vi.mock("react-inlinesvg", () => ({ default: (): null => null }));

beforeEach(() => {
  sessionStorage.clear();
  // Computing styles with all of the components' style sheets takes jsdom seconds, and nothing here depends on them
  document.head.innerHTML = "";
});
afterEach(cleanup);

describe("with Toggle", () => {
  beforeEach(() => {
    render(<Accessibility {...toggleAccessibility} />);
  });

  it("follows the component while it is used", async () => {
    const toggle = screen.getByRole("switch", { name: "Board automations" });
    expect(property("name")).toBe("Board automations");
    expect(property("role")).toBe("Switch");
    expect(property("state")).toBe("On");
    screen.getByText(/Turn the switch off/);

    userEvent.click(toggle);
    await waitFor(() => expect(property("state")).toBe("Off"));
    screen.getByText(/Turn the switch on/);
  });

  it("keeps the state of the component when a control changes, and leaves focus alone", async () => {
    const toggle = screen.getByRole("switch");
    userEvent.click(toggle);
    await waitFor(() => expect(property("state")).toBe("Off"));

    userEvent.click(button("Disabled"));
    expect(screen.getByRole("switch")).toBe(toggle);
    expect((toggle as HTMLInputElement).disabled).toBe(true);
    expect(property("state")).toBe("Off, disabled");
    expect(property("focus")).toBe("Skipped");
    expect(document.activeElement).toBe(button("Disabled"));
    expect(screen.queryByRole("table", { name: "Toggle keyboard commands" })).toBeNull();
    screen.getByText(/Tab skips the disabled switch/);

    userEvent.click(toggle);
    expect(property("state")).toBe("Off, disabled");
  });

  it("reports what is documented apart from what was read", () => {
    const [{ preview, specification, observed }] = reports();
    expect(document.querySelectorAll(`[data-accessibility-preview="${preview}"] [role=switch]`)).toHaveLength(1);
    expect(specification.controls).toEqual([
      { id: "availability", options: ["enabled", "disabled"], selected: "enabled" }
    ]);
    expect(specification.properties[0]).toEqual({
      id: "name",
      by: "consumer",
      observes: "name",
      selector: "[role='switch']",
      expected: "Board automations"
    });
    expect(specification.questions.map(({ id }) => id)).toEqual(["without-aria-label", "standards"]);
    expect(specification.commands.map(({ keys }) => keys)).toEqual([["Tab"], [" "]]);
    expect(observed.properties.name).toEqual({ value: "Board automations", from: "aria-label" });
    expect(observed.problems).toEqual([]);
  });
});

describe("with Tabs", () => {
  it("tells focus from selection and from the visible panel", async () => {
    render(<Accessibility {...tabsAccessibility} />);
    expect(["focus", "selected", "panel"].map(id => property(id))).toEqual([
      "Outside example",
      "Main Table",
      "Main Table"
    ]);

    const chart = screen.getByRole("tab", { name: "Chart" });
    chart.focus();
    await waitFor(() => expect(property("focus")).toBe("Chart"));
    expect(property("selected")).toBe("Main Table");
    screen.getByText("Press Enter or Space to open Chart. Main Table is still selected.");

    fireEvent.click(chart);
    await waitFor(() => expect(property("panel")).toBe("Chart"));
    expect(property("selected")).toBe("Chart");
  });

  it("keeps instances apart", async () => {
    const { container } = render(
      <>
        <Accessibility {...tabsAccessibility} />
        <Accessibility {...tabsAccessibility} />
      </>
    );
    const [one, two] = Array.from(container.children);
    fireEvent.click(within(two as HTMLElement).getByRole("tab", { name: "Calendar" }));
    await waitFor(() => expect(property("panel", two)).toBe("Calendar"));
    expect(property("panel", one)).toBe("Main Table");

    const ids = Array.from(container.querySelectorAll("[id]")).map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    const [first, second] = reports();
    expect(first.preview).not.toBe(second.preview);
    expect([...first.observed.problems, ...second.observed.problems]).toEqual([]);
    expect(first.observed.relationships).toContainEqual({
      attribute: "aria-controls",
      from: `${first.preview}-tab-0`,
      to: `${first.preview}-panel-0`,
      isResolved: true
    });
  });

  it("opens each question on its own", async () => {
    render(<Accessibility {...tabsAccessibility} />);
    const details = document.querySelector<HTMLDetailsElement>("[data-question='standards']");
    details.open = true;
    fireEvent(details, new Event("toggle"));
    await waitFor(() => expect(document.querySelectorAll("details[open]")).toHaveLength(1));
    const link = within(details).getByText(/visible focus/);
    expect(link.getAttribute("href")).toBe("https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html");
    expect(link.getAttribute("rel")).toContain("noopener");
  });
});

describe("with Button", () => {
  it("follows the name into the loading state and back", async () => {
    render(<Accessibility {...buttonAccessibility} />);
    expect(property("name")).toBe("Save");

    userEvent.click(button("Loading"));
    await waitFor(() => expect(property("name")).toBe("loading"));
    expect(property("role")).toBe("Button");
    expect(reports()[0].observed.properties.name).toEqual({ value: "loading", from: "content" });
    expect(reports()[0].observed.problems).toEqual([]);

    userEvent.click(button("Default"));
    await waitFor(() => expect(property("name")).toBe("Save"));
  });

  it("keeps an explicit name while loading", () => {
    render(
      <Accessibility
        {...buttonAccessibility}
        renderPreview={() => (
          <Button loading aria-label="Save board">
            Save
          </Button>
        )}
      />
    );
    expect(property("name")).toBe("Save board");
  });
});

describe("in general", () => {
  it("leaves out what does not apply", () => {
    render(<Accessibility {...attentionBoxAccessibility} />);
    expect(property("role")).toBe("Status");
    screen.getByRole("heading", { name: "What you provide" });
    expect(screen.queryByRole("heading", { name: "Keyboard" })).toBeNull();
    expect(document.querySelector("details, [data-control], [data-hint]")).toBeNull();
  });

  it("does without a preview, and does not call stated values current", () => {
    render(
      <Accessibility
        componentName="Box"
        properties={[{ id: "role", name: "Role", value: "`status`", source: { by: "component", text: "Built in" } }]}
      />
    );
    expect(screen.queryByRole("group")).toBeNull();
    expect(screen.queryByText("Current value")).toBeNull();
    expect(property("role")).toBe("status");
    expect(reports()[0]).toMatchObject({ observed: null });
  });

  it("does not show what a hidden element says", () => {
    render(
      <Accessibility
        componentName="Tabs"
        renderPreview={() => (
          <>
            <button type="button" aria-controls="hidden-panel">
              Chart
            </button>
            <div role="tabpanel" id="hidden-panel" hidden />
          </>
        )}
        properties={[
          { id: "panel", name: "Visible panel", observe: { kind: "controller", selector: "[role='tabpanel']" } }
        ]}
      />
    );
    expect(property("panel")).toBe("Not available");
    expect(reports()[0].observed.properties.panel).toEqual({ value: null, limitation: "target-hidden" });
    expect(reports()[0].observed.problems).toEqual([{ code: "target-hidden", subject: "panel" }]);
  });

  it("only shows and reports questions that have an answer", () => {
    render(
      <Accessibility
        {...toggleAccessibility}
        questions={[
          {
            id: "disabled",
            question: "Why is it skipped?",
            answer: [{ text: "It is disabled.", when: { availability: ["disabled"] } }]
          },
          {
            id: "both",
            question: "What is it?",
            answer: [{ text: "A switch." }, { text: "In use.", when: { availability: ["enabled"] } }]
          }
        ]}
      />
    );
    const shown = () =>
      Array.from(document.querySelectorAll("[data-question]")).map(element => [
        element.getAttribute("data-question"),
        element.querySelectorAll("p").length
      ]);
    const reported = () => reports()[0].specification.questions.map(({ id, answer }) => [id, answer.length]);
    expect(shown()).toEqual([["both", 2]]);
    expect(reported()).toEqual(shown());

    userEvent.click(button("Disabled"));
    expect(shown()).toEqual([
      ["disabled", 1],
      ["both", 1]
    ]);
    expect(reported()).toEqual(shown());
  });

  it("does not render the component again when only its state was read", async () => {
    const renderPreview = vi.fn(toggleAccessibility.renderPreview);
    render(<Accessibility {...toggleAccessibility} renderPreview={renderPreview} />);
    userEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(property("state")).toBe("Off"));
    expect(renderPreview).toHaveBeenCalledTimes(1);
  });

  it("shows the state that a controlled component goes back to", async () => {
    render(
      <Accessibility
        {...toggleAccessibility}
        renderPreview={({ id }) => <Toggle id={id} isSelected aria-label="A" />}
      />
    );
    userEvent.click(screen.getByRole("switch"));
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(property("state")).toBe("On");
  });

  it("says so when the component is not as documented", () => {
    render(<Accessibility {...toggleAccessibility} renderPreview={() => <Toggle />} />);
    expect(reports()[0].observed.problems).toContainEqual(
      expect.objectContaining({ code: "expectation-differs", subject: "name" })
    );
    cleanup();

    render(<Accessibility {...toggleAccessibility} renderPreview={() => <p>Nothing</p>} />);
    expect(property("state")).toBe("Not available");
    expect(reports()[0].observed.problems).toContainEqual({ code: "target-missing", subject: "state" });
  });

  it.each([
    ["Toggle", toggleAccessibility],
    ["Tabs", tabsAccessibility],
    ["Button", buttonAccessibility],
    ["AttentionBox", attentionBoxAccessibility]
  ])("has no violations that axe finds with %s", async (_, props) => {
    const { container } = render(<Accessibility {...props} />);
    expect((await axe(container)).violations).toEqual([]);
  });
});
