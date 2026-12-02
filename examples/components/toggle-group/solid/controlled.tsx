// The Solid port of components/toggle-group/react/controlled.tsx (toggle-group-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { ToggleGroup } from "@bevelo/solid";

const formatting = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];

/** Controlled: the host owns the list and can clear it without a press. */
export function Example() {
  const [pressed, setPressed] = createSignal<string[]>(["italic"]);
  return (
    <div class="stack">
      <ToggleGroup
        label="Controlled formatting"
        items={formatting}
        value={pressed()}
        onChange={setPressed}
      />
      <div class="row">
        <button type="button" onClick={() => setPressed([])}>
          Clear from the host
        </button>
        <p class="muted" data-log>
          {pressed().length === 0 ? "nothing pressed" : pressed().join(" + ")}
        </p>
      </div>
    </div>
  );
}
