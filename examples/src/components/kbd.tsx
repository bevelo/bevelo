import { Kbd } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "kbd",
  title: "Kbd",
  description:
    "A keyboard key or chord, rendered as the keys themselves. `keys` takes a list so a chord is three boxes with the platform separator between them, and `label` is the sentence a screen reader hears instead of the glyphs.",
  notes: [
    "A kbd element reads as its own text; the `<kbd>` tag is what tells assistive technology it is keyboard input. No role is added on top.",
    "label is for the case the glyphs do not read well: a screen reader announcing 'Control' 'plus' 'K' is worse than 'Control K'. Set label and it replaces the visual text for assistive technology only.",
    "keys is a list because a chord is several keys. One entry renders one box; a host writing \"Ctrl+K\" in one string gets one long box with no separator styling.",
    "separator defaults to '+'. Use it to match a platform convention rather than for decoration — the visual box count is what tells a reader how many keys to press.",
    "size only changes the box metrics. A kbd inside a menu item uses sm so it does not set the row's height.",
  ],
  examples: [
    {
      id: "kbd-single",
      title: "One key",
      description: "A single key. The most common use is a shortcut hint beside a menu item.",
      render() {
        return (
          <div className="row">
            <span>Open the palette</span>
            <Kbd keys={["K"]} />
          </div>
        );
      },
    },
    {
      id: "kbd-chord",
      title: "A chord",
      description:
        "Three keys with the separator between them, so the number of boxes matches the number of keys. label gives assistive technology a spoken form.",
      render() {
        return (
          <div className="row">
            <span>Save everything</span>
            <Kbd keys={["Ctrl", "Shift", "S"]} label="Control Shift S" />
          </div>
        );
      },
    },
    {
      id: "kbd-sizes",
      title: "Inline in a sentence",
      description:
        "A kbd used inline with other text at sm. The visual affordance stays and the surrounding text keeps its own line height.",
      render() {
        return (
          <div className="row">
            <span>Press</span>
            <Kbd keys={["\u2318"]} label="Command" size="sm" />
            <span>and</span>
            <Kbd keys={["K"]} size="sm" />
            <span>to search, or</span>
            <Kbd keys={["Esc"]} size="sm" />
            <span>to close.</span>
          </div>
        );
      },
    },
  ],
};
