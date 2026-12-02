import { Icon, IconButton } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "icon-button",
  title: "Icon button",
  description:
    "A button whose visible content is a glyph. It exists because a glyph has no accessible name: `label` is required by the type and renders as aria-label, so an icon button cannot ship without a name the way a plain Button with an icon child can.",
  notes: [
    "label is required by the type and has no fallback. An icon button with no name is announced as 'button', which tells a reader nothing about what it does.",
    "The glyph goes in children as a description, which is what `<Icon name=... />` produces. The button's own text is empty, so the label is the only name source and there is no duplicate announcement.",
    "active renders aria-pressed, which is what a toggle in a toolbar needs. A button that opens a menu needs aria-haspopup instead, which is Tooltip's and Menu's trigger path, not this one.",
    "size and variant select the look through data attributes. A toolbar of icon buttons at sm lines up with a sm input beside it.",
    "disabled uses the native attribute, so the button leaves the tab order. A control that must stay reachable to explain why it is unavailable is a plain Button with focusableWhenDisabled.",
  ],
  examples: [
    {
      id: "icon-button-basic",
      title: "One action",
      description:
        "A single icon button with its required name. The glyph carries no label of its own, so the name is announced once.",
      render() {
        return (
          <div className="row">
            <IconButton label="More actions">
              <Icon name="more-horizontal" />
            </IconButton>
          </div>
        );
      },
    },
    {
      id: "icon-button-toolbar",
      title: "A toolbar of toggles",
      description:
        "Three presses in a row. active writes aria-pressed, so a screen reader hears 'pressed' rather than inferring state from colour.",
      render() {
        return (
          <div className="row" role="toolbar" aria-label="Sorting">
            <IconButton label="Sort ascending" active>
              <Icon name="sort-asc" />
            </IconButton>
            <IconButton label="Sort descending">
              <Icon name="sort-desc" />
            </IconButton>
            <IconButton label="Reset sorting" disabled>
              <Icon name="chevrons-left" />
            </IconButton>
          </div>
        );
      },
    },
    {
      id: "icon-button-sizes",
      title: "Sizes and variants",
      description:
        "The same action at each size. Only the box changes: the name, the state attributes and the press behaviour are identical.",
      render() {
        return (
          <div className="row">
            <IconButton label="Expand" size="sm" variant="ghost">
              <Icon name="chevron-down" />
            </IconButton>
            <IconButton label="Expand" size="md" variant="outline">
              <Icon name="chevron-down" />
            </IconButton>
            <IconButton label="Expand" size="lg" variant="secondary">
              <Icon name="chevron-down" />
            </IconButton>
          </div>
        );
      },
    },
  ],
};
