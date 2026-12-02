// The Solid port of components/tabs/react/missing-value.tsx (tabs-missing-value): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Tabs } from "@bevelo/solid";

const items = [
  { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Back on a tab that exists."] }] },
  { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }] },
];

/** A value that names no tab selects nothing; the tab stop still works. */
export function Example() {
  const [value, setValue] = createSignal("archived");
  return (
    <div class="stack">
      <Tabs label="Messages" value={value()} onChange={setValue} items={items} />
      <p data-log>host value: {value()}</p>
      <button type="button" onClick={() => setValue("inbox")}>
        Point the value at a real tab
      </button>
    </div>
  );
}
