// The Solid port of components/input/react/clearable-toggled.tsx (input-clearable-toggled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Input } from "@bevelo/solid";

/** clearable switched on after mount: same root, same caret, new button. */
export function Example() {
  const [clearable, setClearable] = createSignal(false);
  const [log, setLog] = createSignal("nothing cleared yet");
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => setClearable((on) => !on)}>
          clearable: {clearable() ? "on" : "off"}
        </button>
      </div>
      <Input
        label="Nickname"
        defaultValue="ada"
        clearable={clearable()}
        onChange={(value) => setLog(value === "" ? "empty" : value)}
        onClear={() => setLog("cleared by button or Escape")}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
