// The Solid port of components/toast/react/statuses.tsx (toast-statuses): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Toast } from "@bevelo/solid";
import type { ToastMessage } from "@bevelo/core";

const allStatuses: readonly ToastMessage[] = [
  { id: "info", title: "Sync started", description: "Pulling 1,204 contacts.", status: "info" },
  { id: "success", title: "Contacts synced", description: "1,204 written, none skipped.", status: "success" },
  { id: "warning", title: "Two fields ignored", description: "The CSV has no company column.", status: "warning" },
  { id: "error", title: "Import stopped", description: "Row 508 has an unreadable date.", status: "error" },
];

/** No duration means each message stays until it is dismissed. */
export function Example() {
  const [messages, setMessages] = createSignal<readonly ToastMessage[]>(allStatuses);
  return (
    <div class="stack">
      <Toast
        label="Import notifications"
        messages={messages()}
        onDismiss={(id) => setMessages((current) => current.filter((message) => message.id !== id))}
      />
      <div class="row">
        <button type="button" onClick={() => setMessages(allStatuses)}>Show all four again</button>
      </div>
    </div>
  );
}
