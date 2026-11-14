import { useRef, useState } from "react";
import { Toast } from "@ui-kit/react";
import type { ToastMessage, ToastPosition } from "@ui-kit/core";
import type { ComponentDoc } from "../types";

const allStatuses: ToastMessage[] = [
  { id: "info", title: "Sync started", description: "Pulling 1,204 contacts.", status: "info" },
  { id: "success", title: "Contacts synced", description: "1,204 written, none skipped.", status: "success" },
  { id: "warning", title: "Two fields ignored", description: "The CSV has no company column.", status: "warning" },
  { id: "error", title: "Import stopped", description: "Row 508 has an unreadable date.", status: "error" },
];

export const doc: ComponentDoc = {
  name: "toast",
  title: "Toast",
  description:
    "A host-owned list of transient messages, rendered in a named region and announced by each message's own live region. The host holds the list and each message's duration; the component renders, announces and reports every dismissal.",
  keyboard: [
    { keys: "Tab", does: "Reaches the close button of a message. The region itself is not focusable." },
    {
      keys: "Enter Space",
      does: "Dismisses the message whose close button has focus: the button is native, so the activation is the browser's.",
    },
  ],
  notes: [
    "The host owns the list. A dismissal adds the id to a local set so the message leaves the DOM at once, then calls onDismiss; the host removes the id from messages. Once the id is gone from props the record is pruned, so the same id can be shown again later.",
    "duration is per message. Missing, zero or negative means the message stays until it is dismissed. The default scheduler is a setTimeout wrapper; passing schedule replaces it, and every handle is cancelled when its message leaves or the instance is disposed.",
    "Each message is its own live region: role=alert for errors (assertive), role=status for everything else (polite). The component does not call the platform announcer, so a host must not announce the same text again or it is spoken twice.",
    "The region is declared as a portal so an ancestor's overflow or stacking context cannot clip it, but the React wrapper places the instance root inside its own container: under this adapter the region renders in place, so a clipping ancestor still clips it. Placement and stacking are the stylesheet's job either way.",
    "Messages carry strings only: title and description. There is no slot for rich content, and the close button's accessible name is the literal word Dismiss, so it cannot be relabelled or translated through props.",
    "The component keeps no clock of its own: time is an input, which is why a test can fire the timer without waiting.",
  ],
  examples: [
    {
      id: "toast-basic",
      title: "Basic",
      description:
        "Messages the host adds and the component removes on a timer. Each message dismisses itself after 4000 ms, and the dismissal is reported so the host can drop it from its own list.",
      render() {
        const [messages, setMessages] = useState<ToastMessage[]>([
          {
            id: "saved",
            title: "Draft saved",
            description: "Kept locally until you publish.",
            duration: 4000,
          },
        ]);
        const [next, setNext] = useState(1);
        return (
          <div className="stack">
            <button
              type="button"
              onClick={() => {
                const id = `queued-${next}`;
                setMessages((current) => [
                  ...current,
                  { id, title: `Queued message ${next}`, duration: 4000 },
                ]);
                setNext((count) => count + 1);
              }}
            >
              Add a toast
            </button>
            <Toast
              messages={messages}
              onDismiss={(id) =>
                setMessages((current) => current.filter((message) => message.id !== id))
              }
            />
            <p className="muted">
              Press Add a toast: it leaves on its own after 4000 ms, or at once through its close
              button.
            </p>
          </div>
        );
      },
    },
    {
      id: "toast-statuses",
      title: "Statuses",
      description:
        "The four statuses, none of which expires: an absent duration means the message stays until it is dismissed. The error message is announced assertively, the others politely.",
      render() {
        const [messages, setMessages] = useState<ToastMessage[]>(allStatuses);
        return (
          <div className="stack">
            <Toast
              label="Import notifications"
              messages={messages}
              onDismiss={(id) =>
                setMessages((current) => current.filter((message) => message.id !== id))
              }
            />
            <div className="row">
              <button type="button" onClick={() => setMessages(allStatuses)}>
                Show all four again
              </button>
            </div>
          </div>
        );
      },
    },
    {
      id: "toast-position",
      title: "Position",
      description:
        "position is written to the region as a data attribute and is otherwise the stylesheet's decision. The buttons change it so the attribute can be inspected; this stylesheet does not position the region.",
      render() {
        const [position, setPosition] = useState<ToastPosition>("top-center");
        const [messages, setMessages] = useState<ToastMessage[]>([
          { id: "away", title: "You are back online", status: "success" },
        ]);
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setPosition("top-center")}>
                top-center
              </button>
              <button type="button" onClick={() => setPosition("bottom-right")}>
                bottom-right
              </button>
              <button type="button" onClick={() => setMessages([{ id: "away", title: "You are back online", status: "success" }])}>
                Show the message again
              </button>
            </div>
            <Toast
              position={position}
              messages={messages}
              onDismiss={(id) =>
                setMessages((current) => current.filter((message) => message.id !== id))
              }
            />
            <p data-log>region data-position: {position}</p>
          </div>
        );
      },
    },
    {
      id: "toast-schedule",
      title: "Injected timer",
      description:
        "One message with a duration but a schedule the example supplies: it stores the callback instead of starting a timer, so the auto-dismiss only happens when a person fires it. The same seam lets a test run time at its own pace.",
      render() {
        const [messages, setMessages] = useState<ToastMessage[]>([
          {
            id: "expiring",
            title: "Session expiring",
            description: "Dismissed by the queued callback, not by a clock.",
            duration: 3000,
          },
        ]);
        const queued = useRef<(() => void) | null>(null);
        return (
          <div className="stack">
            <Toast
              messages={messages}
              onDismiss={(id) => {
                setMessages((current) => current.filter((message) => message.id !== id));
                queued.current = null;
              }}
              schedule={(run) => {
                queued.current = run;
                return {
                  cancel: () => {
                    queued.current = null;
                  },
                };
              }}
            />
            <button
              type="button"
              disabled={messages.length === 0}
              onClick={() => {
                const run = queued.current;
                queued.current = null;
                run?.();
              }}
            >
              Fire the queued dismiss
            </button>
            <p className="muted">
              Cancel first with the close button: the queued callback is cancelled with the
              message, so the button has nothing left to fire.
            </p>
          </div>
        );
      },
    },
  ],
};
