import { Button, EmptyState, ErrorState } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "empty-state",
  title: "Empty state",
  description:
    "What a surface shows when it has nothing yet. The title is a heading, so the empty area joins the page's outline rather than being a stray paragraph, and the action slot is where the one thing the user can do goes.",
  notes: [
    "title renders as a heading at headingLevel (default 2). That is what makes an empty state reachable by heading navigation, which is how a reader discovers that the list they expected is intentionally empty.",
    "The heading level is a prop because an empty state inside a card under a page's h1 needs h3, and a hard-coded h2 would break the outline.",
    "action is a description list rendered under the description, for the single next step. More than one action is usually a design smell: an empty surface has one obvious thing to do.",
    "icon is decorative by convention: the title says what happened, so an icon that announced itself would repeat it.",
    "A loading surface is not an empty state. An in-flight list shows a skeleton; this component is for a request that finished with nothing.",
  ],
  examples: [
    {
      id: "empty-state-basic",
      title: "Nothing yet",
      description:
        "The default shape: a heading, a sentence explaining the emptiness, and one action. The heading makes it discoverable by heading navigation.",
      render() {
        return (
          <EmptyState
            title="No documents yet"
            description="Documents you create will appear here. Start with a template or a blank page."
            action={[{ tag: "span", attrs: { "data-slot": "empty-action" }, children: ["New document"] }]}
          />
        );
      },
    },
    {
      id: "empty-state-composed",
      title: "With a real button",
      description:
        "The action is React content when it needs to be interactive: a kit Button inside the slot keeps its own handlers and state.",
      render() {
        return (
          <EmptyState title="No connected accounts" description="Connect a repository to see its activity.">
            <Button label="Connect repository" />
          </EmptyState>
        );
      },
    },
    {
      id: "empty-state-nested",
      title: "Inside a card",
      description:
        "headingLevel=3 inside a card whose title is an h2. The level is a prop precisely so a nested empty state does not break the page outline.",
      render() {
        return (
          <EmptyState
            headingLevel={3}
            title="No members"
            description="Invite someone to start collaborating."
          />
        );
      },
    },
  ],
};
