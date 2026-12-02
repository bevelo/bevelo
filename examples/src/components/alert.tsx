import { Alert, Button } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "alert",
  title: "Alert",
  description:
    "A message attached to a surface: information, success, a warning, or something that went wrong. The role is chosen by severity rather than by a prop the host has to remember — a destructive alert is an alert, the rest are status regions.",
  spec: "APG: Alert",
  notes: [
    "variant=destructive renders role=alert; the other three render role=status. The role difference is the point: an error interrupts, a success message does not.",
    "role=alert is assertive, so an error that appears while the user is typing is announced immediately. A page that shows several at once will interrupt repeatedly; that is a product decision, not a component bug.",
    "dismissible adds a close button with its own accessible name. Dismissing is a state change, so the alert reports it through onDismiss rather than removing itself silently.",
    "leading is a description list rendered before the text, for an icon. An alert that carries an icon still names itself from its title, never from the icon.",
    "title and description are the two text slots; children render after the description for a paragraph that needs markup. Use one of them, not both, so the message is announced once.",
  ],
  examples: [
    {
      id: "alert-variants",
      title: "Four severities",
      description:
        "The destructive alert is announced as an alert; the other three as status. Same markup, different role, because the severity decides how the message arrives.",
      render() {
        return (
          <div className="stack">
            <Alert variant="info" title="Heads up" description="Your trial ends in three days." />
            <Alert variant="success" title="Saved" description="The page was published." />
            <Alert variant="warning" title="Low storage" description="You have used 90% of the workspace quota." />
            <Alert variant="destructive" title="Upload failed" description="The file is larger than 25 MB." />
          </div>
        );
      },
    },
    {
      id: "alert-dismissible",
      title: "Dismissible",
      description:
        "A closable notice. The close button carries its own accessible name, and the alert reports the dismissal rather than removing itself, so the host decides what happens next.",
      render() {
        return (
          <Alert
            variant="info"
            title="New features available"
            description="Boards can now be grouped by two properties at once."
            dismissible
            onDismiss={() => undefined}
          />
        );
      },
    },
    {
      id: "alert-with-action",
      title: "With an action",
      description:
        "Markup in the body rather than a description string: the action button is React content, so it keeps its own state and handlers.",
      render() {
        return (
          <Alert variant="warning" title="Connection lost" dismissible onDismiss={() => undefined}>
            <div className="row">
              <span>Changes are saved locally and will sync when you reconnect.</span>
              <Button label="Retry now" />
            </div>
          </Alert>
        );
      },
    },
  ],
};
