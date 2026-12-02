import { Breadcrumb } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "breadcrumb",
  title: "Breadcrumb",
  description:
    "The path to the current page, as a navigation landmark. It collapses the middle when the trail is long, so a deep path keeps its root and its last steps instead of wrapping onto three lines.",
  spec: "APG: Breadcrumb",
  notes: [
    "The trail is a <nav> with an accessible name (label, default 'Breadcrumb'), which is the landmark a screen reader jumps to by name.",
    "The last item is the current page: it is plain text, not a link, and carries aria-current=page. An item without an href is always plain text, which is how a non-navigable crumb is expressed.",
    "maxItems collapses the middle into a gap that is announced as a step, not as an ellipsis a screen reader would read as punctuation. The first and the last items survive the collapse; what goes is the middle.",
    "separator is the visual divider and is aria-hidden. It communicates nothing a reader needs, so it is kept out of the accessibility tree.",
    "onNavigate receives the item and the event, so a host routing client-side can preventDefault and push its own route instead of a full page load.",
  ],
  examples: [
    {
      id: "breadcrumb-basic",
      title: "A short trail",
      description:
        "Three levels ending on the current page. The last item is text with aria-current, not a link, so a reader is never offered a link to where they already are.",
      render() {
        return (
          <Breadcrumb
            items={[
              { id: "root", label: "Workspace", href: "#breadcrumb-root" },
              { id: "docs", label: "Documents", href: "#breadcrumb-docs" },
              { id: "page", label: "Q4 planning" },
            ]}
          />
        );
      },
    },
    {
      id: "breadcrumb-collapsed",
      title: "Collapsed",
      description:
        "maxItems=4 on a six-deep path. The middle becomes one announced gap; the root and the last two steps stay, which is the part a reader uses to orient.",
      render() {
        return (
          <Breadcrumb
            maxItems={4}
            items={[
              { id: "root", label: "Workspace", href: "#breadcrumb-root" },
              { id: "team", label: "Product", href: "#breadcrumb-product" },
              { id: "area", label: "Docs", href: "#breadcrumb-area" },
              { id: "sect", label: "Planning", href: "#breadcrumb-planning" },
              { id: "sub", label: "Q4", href: "#breadcrumb-q4" },
              { id: "cur", label: "Roadmap" },
            ]}
          />
        );
      },
    },
    {
      id: "breadcrumb-separator",
      title: "A different separator",
      description:
        "The divider is decoration: it is hidden from assistive technology, so a host can use a chevron or a slash without changing what is announced.",
      render() {
        return (
          <Breadcrumb
            separator="›"
            items={[
              { id: "root", label: "Files", href: "#breadcrumb-files" },
              { id: "folder", label: "Reports", href: "#breadcrumb-reports" },
              { id: "cur", label: "2026" },
            ]}
          />
        );
      },
    },
  ],
};
