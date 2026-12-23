import React from "react";
import { TextField } from "@vibe/core";
import { Email } from "@vibe/icons";
import Anatomy, { type AnatomyPart } from "../../../layout/anatomy/Anatomy";

const anatomyParts: AnatomyPart[] = [
  {
    id: "label",
    name: "Label",
    description: "A short name for what to enter. An asterisk marks a required field.",
    selector: "label"
  },
  {
    id: "input",
    name: "Input",
    description: "Where people type. It shows a placeholder while empty.",
    selector: "input"
  },
  {
    id: "icon",
    name: "Icon (optional)",
    description: "Supports the field or its message. It can also be clickable."
  },
  {
    id: "helper",
    name: "Helper text (optional)",
    description: "Explains requirements or shows an example. Validation messages appear here too.",
    side: "bottom"
  },
  {
    id: "count",
    name: "Character count (optional)",
    description: "Shows how much is typed when there is a limit.",
    side: "bottom",
    selector: "[aria-label='Input char count']"
  }
];

const AnatomyIcon = (props: React.ComponentProps<typeof Email>) => <Email {...props} data-part="icon" />;

export const TextFieldAnatomy = () => (
  <Anatomy parts={anatomyParts}>
    <div style={{ width: 320 }}>
      <TextField
        id="anatomy-text-field"
        title="Email"
        placeholder="name@company.com"
        size="medium"
        icon={AnatomyIcon}
        validation={{ text: <span data-part="helper">Use your work email</span> }}
        showCharCount
        maxLength={50}
      />
    </div>
  </Anatomy>
);
