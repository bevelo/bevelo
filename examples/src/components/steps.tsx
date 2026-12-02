import { Steps } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "steps",
  title: "Steps",
  description:
    "Progress through a fixed sequence, as a list. Each step says whether it is done, current or still ahead, and an interactive step reports a request to jump — the component never moves the flow itself.",
  spec: "APG: Listbox",
  notes: [
    "The list is an ordered list; each step's state is exposed through aria-current=step on the current one, so a reader hears where they are without reading every label.",
    "current takes the step's id, not an index, so a step list that is reordered or filtered keeps pointing at the same step.",
    "disabled marks a step visible but not reachable yet; a step that failed validation is usually shown with a description rather than disabled, so the reason the user is stuck is visible.",
    "onSelect reports the id of the step a user asked to open. Whether that is allowed is the flow's decision — a component that refused the jump would have to know the validation rules.",
    "orientation=vertical is for a settings sidebar or a long wizard; the horizontal one is for a header. The visual and the announced orientation change together.",
  ],
  examples: [
    {
      id: "steps-horizontal",
      title: "A horizontal flow",
      description:
        "Three steps with the second current. aria-current=step is what a screen reader announces; the visual emphasis is the stylesheet's read of the same state.",
      render() {
        return (
          <Steps
            current="details"
            items={[
              { id: "plan", label: "Plan", description: "Choose a tier" },
              { id: "details", label: "Details", description: "Billing and address" },
              { id: "review", label: "Review", description: "Confirm and pay" },
            ]}
          />
        );
      },
    },
    {
      id: "steps-vertical",
      title: "A vertical flow",
      description:
        "vertical for a long wizard. The same ids and states, a different axis — the announced orientation changes with it.",
      render() {
        return (
          <Steps
            orientation="vertical"
            current="connect"
            items={[
              { id: "account", label: "Create account" },
              { id: "connect", label: "Connect a repository", description: "Read-only access is enough" },
              { id: "invite", label: "Invite the team", disabled: true },
              { id: "done", label: "Start working", disabled: true },
            ]}
          />
        );
      },
    },
    {
      id: "steps-complete",
      title: "At the end",
      description:
        "The last step current and the earlier ones done. A completed flow keeps the same shape, so a reader can look back at what they did.",
      render() {
        return (
          <Steps
            current="review"
            items={[
              { id: "plan", label: "Plan" },
              { id: "details", label: "Details" },
              { id: "review", label: "Review" },
            ]}
          />
        );
      },
    },
  ],
};
