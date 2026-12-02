import { Badge } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "badge",
  title: "Badge",
  description:
    "A short status word or count attached to another surface. Presentation only: a badge carries no role, because what a reader needs is the word or the number itself, not a container announced around three characters.",
  notes: [
    "No role, no live region, no announcement. A badge that must announce a change is a status region, which is a different component and belongs to the host.",
    "dot is decorative: it repeats in colour what the label already says, so it is aria-hidden rather than exposed as a second fact.",
    "variant selects the look through data-variant; the stylesheet keys on that attribute, so a host that themes badges themes attributes, not class names.",
    "A badge is inline and sized to its content. A host that needs a count in a fixed slot gives the parent a width, not the badge.",
    "label is used only when no children are given; children win, which keeps `<Badge>3 new</Badge>` and `<Badge label=\"3 new\" />` equivalent.",
  ],
  examples: [
    {
      id: "badge-variants",
      title: "The six looks",
      description:
        "Every variant in one row. They differ in colour and weight only: the text, the size and the semantics are identical, so a status never depends on colour alone.",
      render() {
        return (
          <div className="row">
            <Badge label="Default" />
            <Badge label="Secondary" variant="secondary" />
            <Badge label="Outline" variant="outline" />
            <Badge label="Ghost" variant="ghost" />
            <Badge label="Destructive" variant="destructive" />
            <Badge label="Link" variant="link" />
          </div>
        );
      },
    },
    {
      id: "badge-dot",
      title: "With a status dot",
      description:
        "The dot is hidden from assistive technology, so the badge is announced as its text once rather than as a colour plus a word.",
      render() {
        return (
          <div className="row">
            <Badge label="Live" variant="secondary" dot />
            <Badge label="Degraded" variant="outline" dot />
            <Badge label="Down" variant="destructive" dot />
          </div>
        );
      },
    },
    {
      id: "badge-sizes",
      title: "Sizes and counts",
      description:
        "A count badge next to a label at each size. A badge never shrinks its text below the size's floor, so a two-digit count stays legible.",
      render() {
        return (
          <div className="stack">
            <div className="row">
              <span>Inbox</span>
              <Badge label="12" size="sm" />
            </div>
            <div className="row">
              <span>Inbox</span>
              <Badge label="12" size="md" />
            </div>
            <div className="row">
              <span>Inbox</span>
              <Badge label="12" size="lg" />
            </div>
          </div>
        );
      },
    },
  ],
};
