// The Solid port of components/tabs/react/controlled.tsx (tabs-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Tabs } from "@bevelo/solid";

const items = [
  { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Four unread messages."] }] },
  { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }] },
  { value: "sent", label: "Sent", content: [{ tag: "p", children: ["Nothing new since Tuesday."] }] },
];

/** Controlled: the prop is the selection; the host button writes it directly. */
export function Example() {
  const [value, setValue] = createSignal("inbox");
  return (
    <div class="stack">
      <Tabs label="Messages" value={value()} onChange={setValue} items={items} />
      <p data-log>host value: {value()}</p>
      <button type="button" onClick={() => setValue("sent")}>
        Select Sent from the host
      </button>
    </div>
  );
}
