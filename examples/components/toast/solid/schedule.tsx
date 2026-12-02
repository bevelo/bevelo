// The Solid port of components/toast/react/schedule.tsx (toast-schedule): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Toast } from "@bevelo/solid";
import type { ToastMessage, ToastSchedule } from "@bevelo/core";

/** An injected schedule stores the callback; nothing fires until the host does. */
export function Example() {
  const [messages, setMessages] = createSignal<ToastMessage[]>([
    {
      id: "expiring",
      title: "Session expiring",
      description: "Dismissed by the queued callback, not by a clock.",
      duration: 3000,
    },
  ]);
  let queued: (() => void) | null = null;
  const schedule: ToastSchedule = (run) => {
    queued = run;
    return {
      cancel: () => {
        queued = null;
      },
    };
  };
  const fire = (): void => {
    const run = queued;
    queued = null;
    run?.();
  };
  return (
    <div class="stack">
      <Toast
        messages={messages()}
        onDismiss={(id) => {
          setMessages((current) => current.filter((message) => message.id !== id));
          queued = null;
        }}
        schedule={schedule}
      />
      <button type="button" disabled={messages().length === 0} onClick={fire}>
        Fire the queued dismiss
      </button>
      <p class="muted">
        Cancel first with the close button: the queued callback is cancelled with the message,
        so the button has nothing left to fire.
      </p>
    </div>
  );
}
