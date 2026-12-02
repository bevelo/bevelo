// The Solid port of components/toast/react/position.tsx (toast-position): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Toast } from "@bevelo/solid";
import type { ToastMessage, ToastPosition } from "@bevelo/core";

/** position is a data attribute on the region; placing it is the stylesheet's job. */
export function Example() {
  const [position, setPosition] = createSignal<ToastPosition>("top-center");
  const [messages, setMessages] = createSignal<ToastMessage[]>([
    { id: "away", title: "You are back online", status: "success" },
  ]);
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => setPosition("top-center")}>top-center</button>
        <button type="button" onClick={() => setPosition("bottom-right")}>bottom-right</button>
        <button
          type="button"
          onClick={() => setMessages([{ id: "away", title: "You are back online", status: "success" }])}
        >
          Show the message again
        </button>
      </div>
      <Toast
        position={position()}
        messages={messages()}
        onDismiss={(id) => setMessages((current) => current.filter((message) => message.id !== id))}
      />
      <p data-log>region data-position: {position()}</p>
    </div>
  );
}
