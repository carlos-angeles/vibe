import React from "react";
import { AttentionBox, Button, Tab, TabList, TabPanel, TabPanels, TabsContext, Toggle } from "@vibe/core";
import { type AccessibilityProps } from "../Accessibility.types";
import { OUTSIDE_EXAMPLE } from "../observe";

/** Examples for tests, with real components. Documentation pages do not use them. */

export const toggleAccessibility: AccessibilityProps = {
  componentName: "Toggle",
  introduction:
    "Give the switch a name that describes the setting. Use the same `aria-label` whether the switch is on or off.",
  title: "Switch behaviour",
  controls: [
    {
      id: "availability",
      name: "availability",
      options: [
        { id: "enabled", name: "Enabled" },
        { id: "disabled", name: "Disabled" }
      ]
    }
  ],
  renderPreview: ({ controls, id }) => (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: "8px 36px" }}>
      <span style={{ fontSize: 16, fontWeight: 500 }}>Board automations</span>
      <Toggle id={`${id}-toggle`} aria-label="Board automations" disabled={controls.availability === "disabled"} />
    </div>
  ),
  properties: [
    {
      id: "name",
      name: "Accessible name",
      observe: { kind: "name", selector: "[role='switch']" },
      expected: "Board automations",
      source: { by: "consumer", text: "You set `aria-label`" }
    },
    {
      id: "role",
      name: "Role",
      observe: { kind: "role", selector: "[role='switch']" },
      expected: "Switch",
      source: { by: "component", text: "Built into Toggle" }
    },
    {
      id: "state",
      name: "State",
      observe: { kind: "state", selector: "[role='switch']" },
      source: { by: "component", text: "Toggle tracks `checked`" }
    },
    {
      id: "focus",
      name: "Keyboard focus",
      observe: { kind: "tab-stops", selector: "[role='switch']" },
      expected: "One tab stop",
      source: { by: "browser", text: "Native checkbox" },
      when: { availability: ["enabled"] }
    },
    {
      id: "focus",
      name: "Keyboard focus",
      observe: { kind: "tab-stops", selector: "[role='switch']" },
      expected: "Skipped",
      source: { by: "browser", text: "Native disabled input" },
      when: { availability: ["disabled"] }
    }
  ],
  keyboard: {
    commands: [
      {
        keys: ["Tab"],
        action: "Focus the switch. Press again to move on.",
        basis: "observed",
        when: { availability: ["enabled"] }
      },
      {
        keys: [" "],
        action: "Turn the switch off. Focus stays on the switch.",
        basis: "observed",
        when: { state: ["On"] }
      },
      {
        keys: [" "],
        action: "Turn the switch on. Focus stays on the switch.",
        basis: "observed",
        when: { state: ["Off"] }
      }
    ],
    notes: [
      {
        text: "Tab skips the disabled switch. Its state can’t be changed by the user.",
        basis: "observed",
        when: { availability: ["disabled"] }
      }
    ]
  },
  questions: [
    {
      id: "without-aria-label",
      question: "What happens without `aria-label`?",
      answer: [
        {
          text: "In this example, the name becomes “Off On”. The nearby “Board automations” text is separate from the switch. Hiding both state labels would leave the switch unnamed.",
          basis: "observed"
        }
      ]
    },
    {
      id: "standards",
      question: "Which accessibility standards apply?",
      placement: "end",
      answer: [
        {
          text: "WCAG requires [a name, role and value (4.1.2)](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html) and [keyboard operation (2.1.1)](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html).",
          basis: "requirement"
        },
        {
          text: "The [WAI-ARIA Switch pattern](https://www.w3.org/WAI/ARIA/apg/patterns/switch/) recommends Space to change the state. Enter is optional, and Toggle does not use it.",
          basis: "recommendation"
        }
      ]
    }
  ]
};

const VIEWS = [
  { name: "Main Table", content: ["To do: 4", "In progress: 2", "Done: 6"] },
  { name: "Chart", content: ["To do: 33%", "In progress: 17%", "Done: 50%"] },
  { name: "Calendar", content: ["Mon: 3 tasks", "Tue: 5 tasks", "Wed: 4 tasks"] }
];

export const tabsAccessibility: AccessibilityProps = {
  componentName: "Tabs",
  introduction:
    "Move between tabs without changing the view. While you use the tabs, the focus ring shows where you are. The underline shows which tab is selected.",
  title: "Focus and selection",
  renderPreview: ({ id }) => (
    <div
      style={{
        boxSizing: "border-box",
        width: "min(100%, 430px)",
        // Never narrower than the tabs on one line. Where they do not fit, the space beside them goes first, and the
        // preview scrolls for the rest.
        minWidth: "min-content",
        whiteSpace: "nowrap",
        padding: "12px clamp(0px, 100% - 290px, 8px) 16px",
        borderRadius: 8,
        background: "var(--primary-background-color)"
      }}
    >
      <TabsContext id={`${id}-tabs`}>
        <TabList id={`${id}-list`}>
          {VIEWS.map(({ name }, index) => (
            <Tab key={name} id={`${id}-tab-${index}`}>
              {name}
            </Tab>
          ))}
        </TabList>
        <TabPanels id={`${id}-panels`}>
          {VIEWS.map(({ name, content }, index) => (
            <TabPanel key={name} id={`${id}-panel-${index}`}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 20px", padding: "16px 8px 0" }}>
                {content.map(item => (
                  <span key={item}>{item}</span>
                ))}
              </div>
            </TabPanel>
          ))}
        </TabPanels>
      </TabsContext>
    </div>
  ),
  hint: ({ focus, selected }) => {
    if (!focus || !selected) return "";
    if (focus === OUTSIDE_EXAMPLE) return `Click ${selected}, then press → to focus another tab without opening it.`;
    if (focus === selected) return "Use ← and → to move focus. The current panel stays open.";
    return `Press Enter or Space to open ${focus}. ${selected} is still selected.`;
  },
  properties: [
    { id: "focus", name: "Keyboard focus", observe: { kind: "focus" } },
    {
      id: "selected",
      name: "Selected tab",
      observe: { kind: "name", selector: "[role='tab'][aria-selected='true']" }
    },
    { id: "panel", name: "Visible panel", observe: { kind: "controller", selector: "[role='tabpanel']" } }
  ],
  keyboard: {
    commands: [
      { keys: ["Tab"], action: "Enter the tab list. Press again to leave it.", basis: "observed" },
      {
        keys: ["ArrowLeft", "ArrowRight"],
        action: "Move focus between tabs, wrapping at either end.",
        basis: "observed"
      },
      { keys: ["Enter", " "], action: "Open the panel of the tab you moved focus to.", basis: "observed" },
      { keys: ["Home", "End"], action: "Focus the first or last tab.", basis: "observed" }
    ],
    notes: [
      {
        text: "The first time you arrive with Tab, the first arrow key press goes to the first tab. After that, each press moves one tab.",
        basis: "observed"
      },
      {
        text: "Enter and Space cause an error in Tabs if you press them right after arriving with Tab for the first time. The open panel stays open. Move focus with another key first.",
        basis: "observed"
      }
    ]
  },
  questions: [
    {
      id: "one-tab-stop",
      question: "Why doesn’t Tab visit every tab?",
      answer: [
        {
          text: "The tab list is one stop in the page’s Tab sequence. Arrow keys let you explore the choices inside it. That way, someone who just wants the content can reach it without crossing every tab."
        }
      ]
    },
    {
      id: "manual-activation",
      question: "Why does the panel stay open when focus moves?",
      answer: [
        {
          text: "Tabs uses manual activation. You can read the tab names before choosing a view, which helps most when loading a panel takes time."
        }
      ]
    },
    {
      id: "relationships",
      question: "How are tabs connected to their panels?",
      placement: "end",
      answer: [
        {
          text: "Give each `TabPanel` a unique `id` and keep panels in the same order as tabs. `TabsContext` uses those ids to set `aria-controls` on each tab.",
          basis: "implementation"
        },
        {
          text: "The [WAI-ARIA Tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) also names each panel from its tab with `aria-labelledby`. `TabPanel` does not set it, so the panel has no name of its own.",
          basis: "recommendation"
        }
      ]
    },
    {
      id: "standards",
      question: "Which accessibility standards apply?",
      placement: "end",
      answer: [
        {
          text: "WCAG covers [keyboard operation (2.1.1)](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html), [visible focus (2.4.7)](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html) and [name, role and value (4.1.2)](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html).",
          basis: "requirement"
        },
        {
          text: "The [WAI-ARIA Tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) recommends that arrow keys move from the current tab, and that Enter and Space open the focused one whenever it is not open yet. Home and End are optional. The keyboard notes say where Tabs differs.",
          basis: "recommendation"
        }
      ]
    }
  ]
};

/** Not interactive: no controls, hint or keyboard table */
export const attentionBoxAccessibility: AccessibilityProps = {
  componentName: "AttentionBox",
  title: "Announcements",
  renderPreview: () => <AttentionBox title="Heads up" text="Your trial ends soon." closeButtonAriaLabel="Close" />,
  properties: [
    {
      id: "role",
      name: "Role",
      observe: { kind: "role", selector: "[role='status'], [role='alert']" },
      expected: "Status",
      source: { by: "component", text: "Follows `type`" }
    }
  ],
  responsibilities: [{ text: "Keep `text` short. It is inside a live region.", basis: "guidance" }]
};

/** Its name changes with a control */
export const buttonAccessibility: AccessibilityProps = {
  componentName: "Button",
  title: "Loading",
  controls: [
    {
      id: "loading",
      name: "loading",
      options: [
        { id: "off", name: "Default" },
        { id: "on", name: "Loading" }
      ]
    }
  ],
  renderPreview: ({ controls, id }) => (
    <Button id={`${id}-button`} loading={controls.loading === "on"}>
      Save
    </Button>
  ),
  properties: [
    { id: "name", name: "Accessible name", observe: { kind: "name", selector: "button" } },
    { id: "role", name: "Role", observe: { kind: "role", selector: "button" } }
  ]
};
