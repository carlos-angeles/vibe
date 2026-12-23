import React from "react";
import { Chips } from "@vibe/core";
import { StorybookLink, Tip } from "vibe-storybook-components";
import Anatomy, { type AnatomyPart } from "../../../layout/anatomy/Anatomy";
import person1 from "../Avatar/assets/person1.png";

export const TipLabel = () => (
  <Tip>
    Chips will always show up in context of a field. If you just need to add information, use{" "}
    <StorybookLink page="Components/Label" size="small">
      Label.
    </StorybookLink>
  </Tip>
);

const anatomyParts: AnatomyPart[] = [
  {
    id: "container",
    name: "Container",
    description: "Holds the content and grows to fit it. Its color can indicate a category or status.",
    side: "bottom",
    selector: "[data-vibe='Chips']"
  },
  {
    id: "visual",
    name: "Avatar or icon (optional)",
    description: "Supports the label with a person or symbol. Sits before or after it.",
    selector: "[data-vibe='Avatar']"
  },
  { id: "label", name: "Label", description: "Names the person, item or category the chip represents." },
  {
    id: "remove",
    name: "Remove button (optional)",
    description: "Lets people remove the chip. Read-only and disabled chips do not have it.",
    selector: "[aria-label='Remove Julia Martinez']"
  }
];

export const ChipsAnatomy = () => (
  <Anatomy parts={anatomyParts}>
    <Chips
      id="anatomy-chip"
      label={<span data-part="label">Julia Martinez</span>}
      leftAvatar={person1}
      closeButtonAriaLabel="Remove Julia Martinez"
    />
  </Anatomy>
);
