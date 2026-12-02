// The Solid port of components/select/react/controller.tsx (select-controller): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Select, createSelectController } from "@bevelo/solid";

const statuses = [
  { value: "backlog", label: "Backlog" },
  { value: "todo", label: "Todo" },
  { value: "in-progress", label: "In Progress" },
  { value: "done", label: "Done" },
];

export function Example() {
  const status = createSelectController();
  const [log, setLog] = createSignal("");
  const openAndWait = (): void => {
    status.open();
    setLog(`Opened, with ${String(status.getValue() ?? "nothing")}`);
  };
  return (
    <div data-slot="stack">
      <div data-slot="controls">
        <button type="button" onClick={openAndWait}>Open and Wait</button>
        <button type="button" onClick={() => status.setValue("done")}>Mark Done</button>
        <button type="button" onClick={() => status.clear()}>Clear</button>
        <button type="button" onClick={() => status.focus()}>Focus</button>
      </div>
      <Select label="Status" options={statuses} placeholder="Select a status" controller={status} />
      <p data-log>{log()}</p>
    </div>
  );
}
