import { Badge, Icon, Item } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "item",
  title: "Item",
  description:
    "One row of a list, a menu-like surface or a settings page: a leading slot, a title, a description, a trailing slot and free-form content. It is layout and semantics, not a control — a row that responds to a press wraps its own button or link.",
  notes: [
    "The title is the row's identity and description is the supporting line. meta is a short trailing fact (a time, a count) rendered outside the title so a stylesheet can align it.",
    "leading and trailing are description lists: an avatar, an icon, a badge, a chevron. They are not interactive; a press target belongs to the caller's button around the whole row.",
    "variant=interactive is the visual affordance for a row that the caller has made pressable. It changes hover and focus styling only — the component does not add a role, a tabindex or a handler.",
    "size=sm tightens the row for a dense rail. The type scale does not shrink, so the row stays readable at both sizes.",
    "children render under the description as free content, which is where a two-line body or a chip row goes. A host that needs only a title and a description leaves them out.",
    "actionsStart/actionsEnd turn the row into a swipe row: drag horizontally to reveal the tray, or travel past sixty percent of the row to run onFullSwipe. ArrowLeft and ArrowRight open the side they point at and Escape closes; a disabled row never swipes.",
  ],
  examples: [
    {
      id: "item-basic",
      title: "Title and description",
      description:
        "A settings row: a leading icon, a title, a supporting line and a badge in the trailing slot. Nothing in it is interactive.",
      render() {
        return (
          <Item
            title="Two-factor authentication"
            description="Ask for a code from an app at each sign-in."
            leading={[{ tag: "span", attrs: { "data-slot": "item-icon" }, children: ["\u{1F512}"] }]}
            trailing={[{ tag: "span", attrs: { "data-slot": "item-trailing" }, children: ["On"] }]}
          />
        );
      },
    },
    {
      id: "item-interactive",
      title: "A row the host makes pressable",
      description:
        "The row is wrapped in the caller's own button, and variant=outline is the visual affordance for that. The component adds no handler, so the press behaviour stays where the routing already is.",
      render() {
        return (
          <button type="button" style={{ all: "unset", display: "block", width: "100%" }}>
            <Item
              variant="outline"
              title="Q4 planning"
              description="Edited 2 hours ago by Sam"
              meta="12 blocks"
              trailing={[{ tag: "span", attrs: { "data-slot": "item-chevron" }, children: ["\u203A"] }]}
            />
          </button>
        );
      },
    },
    {
      id: "item-swipe",
      title: "Swipe actions",
      description:
        "Action trays at the reading edges make the row a swipe row. Drag left to reveal the end tray; a full swipe runs onFullSwipe and closes the row. Try the arrow keys on the row too.",
      render() {
        return (
          <Item
            title="Q4 planning notes"
            description="Edited 2 hours ago by Sam"
            actionsEnd={[
              { tag: "button", attrs: { type: "button", "data-slot": "item-action" }, children: ["Archive"] },
              { tag: "button", attrs: { type: "button", "data-slot": "item-action" }, children: ["Delete"] },
            ]}
            onFullSwipe={() => {
              window.alert("Deleted");
              return true;
            }}
          />
        );
      },
    },
    {
      id: "item-dense",
      title: "A dense rail",
      description:
        "size=sm with a trailing badge, for a sidebar or a picker. The row is shorter; the type stays the same size.",
      render() {
        return (
          <div className="stack">
            <Item size="sm" title="Inbox" meta="12" leading={[{ tag: "span", attrs: {}, children: ["\u{1F4E5}"] }]} />
            <Item size="sm" title="Drafts" meta="3" leading={[{ tag: "span", attrs: {}, children: ["\u{1F4DD}"] }]} />
            <Item size="sm" title="Archive" leading={[{ tag: "span", attrs: {}, children: ["\u{1F4E6}"] }]} />
          </div>
        );
      },
    },
  ],
};
