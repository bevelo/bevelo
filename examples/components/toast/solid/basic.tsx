// The Solid port of components/toast/react/basic.tsx (toast-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Toast } from "@bevelo/solid";
import type { ToastMessage } from "@bevelo/core";

/** The host owns the list; the component removes each message on its timer. */
export function Example() {
  const [messages, setMessages] = createSignal<ToastMessage[]>([
    {
      id: "saved",
      title: "Draft saved",
      description: "Kept locally until you publish.",
      duration: 4000,
    },
  ]);
  let next = 1;
  const add = (): void => {
    const id = "queued-" + next;
    setMessages((current) => [...current, { id, title: "Queued message " + next, duration: 4000 }]);
    next += 1;
  };
  return (
    <div class="stack">
      <button type="button" onClick={add}>Add a toast</button>
      <Toast
        messages={messages()}
        onDismiss={(id) => setMessages((current) => current.filter((message) => message.id !== id))}
      />
    </div>
  );
}
