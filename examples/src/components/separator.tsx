import { Button, Separator } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "separator",
  title: "Separator",
  description:
    "A layout line between two areas, either decorative or meaningful. The two cases are separate props rather than one flag: a decorative line is removed from the accessibility tree, while a semantic separator is exposed with a role, an orientation and, when context does not explain it, a name.",
  spec: "APG: Separator",
  notes: [
    "decorative renders role=none and no ARIA at all, so a screen reader never reaches it; a semantic separator renders role=separator plus aria-orientation.",
    "label is only used when the separator is semantic. It is the accessible name, not visible text, so a labelled horizontal separator still draws as a plain line.",
    "The element is a div with no tabindex: separators are never focusable and carry no keyboard interaction.",
    "Sizing and colour come from the stylesheet through data-orientation, and a decorative line has no role for a stylesheet to key on, so a host that shows one styles data-decorative.",
    "A semantic separator is exposed only as a separator; it is the host's job to make the two areas it divides meaningful (headings, landmarks).",
  ],
  examples: [
    {
      id: "separator-horizontal",
      title: "Semantic, horizontal",
      description:
        "Two blocks with a labelled separator between them. The label is announced for the separator and is not drawn.",
      render() {
        return (
          <div className="stack">
            <p>Above the line: the first block of content.</p>
            <Separator label="Section break" />
            <p>Below the line: the next block of content.</p>
          </div>
        );
      },
    },
    {
      id: "separator-vertical",
      title: "Semantic, vertical",
      description:
        "orientation=vertical draws a line between two inline areas; the same element is announced with a vertical orientation.",
      render() {
        return (
          <div className="row">
            <span>Left area</span>
            <Separator orientation="vertical" label="Between left and right" />
            <span>Right area</span>
          </div>
        );
      },
    },
    {
      id: "separator-decorative",
      title: "Decorative",
      description:
        "A toolbar needs visual grouping but nothing to announce. decorative gives the line no role, no orientation and no name, so assistive technology walks straight past it.",
      render() {
        return (
          <div className="row">
            <Button label="Cut" />
            <Button label="Copy" />
            <Separator decorative orientation="vertical" />
            <Button label="Paste" />
            <Button label="Paste plain" />
          </div>
        );
      },
    },
  ],
};
