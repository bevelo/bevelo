import { Input, InputGroup } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "input-group",
  title: "Input group",
  description:
    "A text field with a static affix before or after it, or an action attached to it. The affix is part of the field's own box, so the focus ring and the invalid state cover the whole control rather than the input alone.",
  notes: [
    "The control is the host's: pass an Input as the child. The group supplies the box, the affixes and the attached button, and places the child in its content slot.",
    "addonStart and addonEnd are text affixes: a currency symbol, a unit, a domain suffix. They sit inside the control's box but outside the input, so a screen reader reads them as adjacent text rather than as the field's value.",
    "buttonLabel adds an attached action. The button is inside the group, so clicking it does not blur the field the way a sibling button would.",
    "label names the group when the control inside has no name of its own; if the child Input already has a label, leave the group's empty so the field is named once.",
    "invalid writes data-invalid on the group, so a stylesheet can paint the whole box. A group that only coloured the input would leave the affix looking valid.",
  ],
  examples: [
    {
      id: "input-group-affixes",
      title: "Prefix and suffix",
      description:
        "A price field with a currency affix before it and a unit after it. The Input is the host's, so its own label and value props apply.",
      render() {
        return (
          <InputGroup addonStart="$" addonEnd="/ month">
            <Input label="Monthly budget" defaultValue="1200" />
          </InputGroup>
        );
      },
    },
    {
      id: "input-group-action",
      title: "With an attached action",
      description:
        "A search field and its button in one box. The button is inside the group, so the focus ring covers both and the click does not blur the field.",
      render() {
        return (
          <InputGroup buttonLabel="Search">
            <Input label="Search the workspace" placeholder="Type to search" />
          </InputGroup>
        );
      },
    },
    {
      id: "input-group-invalid",
      title: "Invalid",
      description:
        "invalid paints the whole group, affixes included. A field that went red on the input alone would leave the suffix looking healthy.",
      render() {
        return (
          <InputGroup addonEnd=".verdeln.app" invalid>
            <Input label="Workspace slug" defaultValue="my workspace" />
          </InputGroup>
        );
      },
    },
  ],
};
