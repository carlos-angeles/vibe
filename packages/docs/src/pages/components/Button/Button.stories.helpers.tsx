import React from "react";
import { Button } from "@vibe/core";
import { Calendar } from "@vibe/icons";
import { StorybookLink, Tip } from "vibe-storybook-components";
import Anatomy, { type AnatomyPart } from "../../../layout/anatomy/Anatomy";

export const TipIconButton = () => (
  <Tip>
    If you need to use icon as button with no text, check out{" "}
    <StorybookLink page="Components/IconButton" size="small">
      IconButton
    </StorybookLink>{" "}
    component
  </Tip>
);

const anatomyParts: AnatomyPart[] = [
  {
    id: "container",
    name: "Container",
    description: "The clickable area. Its look follows the kind and color, and its height follows the size.",
    side: "bottom",
    selector: "[data-vibe='Button']"
  },
  { id: "icon", name: "Icon (optional)", description: "Sits before or after the label." },
  { id: "label", name: "Label", description: "Names the action in a word or two." }
];

const AnatomyIcon = (props: React.ComponentProps<typeof Calendar>) => <Calendar {...props} data-part="icon" />;

export const ButtonAnatomy = () => (
  <Anatomy parts={anatomyParts}>
    <Button id="anatomy-button" leftIcon={AnatomyIcon}>
      <span data-part="label">Schedule meeting</span>
    </Button>
  </Anatomy>
);
