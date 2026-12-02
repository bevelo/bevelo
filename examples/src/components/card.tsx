import { Button, Card, Separator } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "card",
  title: "Card",
  description:
    "A titled surface with a body, an optional action row and an optional footer. One component carries all three parts instead of five nested exports, so a host describes one surface rather than spelling out three divs. A titled card is a named region; an untitled card has no role at all.",
  notes: [
    "A card with a title renders role=region and aria-labelledby pointing at the heading, so a screen reader can jump to it by name. An untitled card renders no role: a nameless region is an announcement with nothing in it.",
    "The heading level is a prop (headingLevel, default 2). A card inside a page's own section needs a deeper level, and a card used as a dialog body needs none of the page's outline.",
    "action is a description list rendered in the header, after the title; footer is a separate row. Both are description children, not React nodes, so they are JSON-serialisable and can be produced from data.",
    "children is the body. A host that writes JSX into a card gets it portalled into the body slot, so a kit Button inside a card stays a React component.",
    "size=sm tightens the padding for dense surfaces such as a stats rail; it changes spacing only, never the type scale.",
  ],
  examples: [
    {
      id: "card-basic",
      title: "Titled with an action",
      description:
        "The common case: a heading, one action in the header, body text, and a footer with a destructive confirmation. The region is named by its heading.",
      render() {
        return (
          <Card
            title="Billing"
            description="Update your payment method and review invoices."
            action={[{ tag: "span", attrs: { "data-slot": "card-action" }, children: ["Current plan: Pro"] }]}
            footer={[
              { tag: "span", attrs: { "data-slot": "card-footer-note" }, children: ["Next charge on the 1st"] },
            ]}
          >
            {"Your card ends in 4242. Invoices are emailed to the workspace owner."}
          </Card>
        );
      },
    },
    {
      id: "card-untitled",
      title: "Untitled",
      description:
        "No title means no role: the surface is purely visual, which is what a card used as a wrapper inside something else already named needs.",
      render() {
        return (
          <Card>
            <div className="stack">
              <strong>Usage this month</strong>
              <span>1,204 of 2,000 requests</span>
            </div>
          </Card>
        );
      },
    },
    {
      id: "card-composed",
      title: "Composed body",
      description:
        "A card whose body holds interactive controls. The controls are React content portalled into the body slot, so their state and handlers belong to React.",
      render() {
        return (
          <Card
            title="Invite a teammate"
            description="They join as a member of this workspace."
            action={[]}
            size="sm"
          >
            <div className="row">
              <Button label="Send invite" />
              <Separator decorative orientation="vertical" />
              <Button label="Copy link" />
            </div>
          </Card>
        );
      },
    },
  ],
};
