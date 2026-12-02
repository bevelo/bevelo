// The Solid port of components/toggle-group/react/disabled.tsx (toggle-group-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { ToggleGroup } from "@bevelo/solid";

const formatting = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];
const alignment = [
  { value: "left", label: "Left" },
  { value: "center", label: "Centre", disabled: true },
  { value: "right", label: "Right" },
];

/** Group disabled has no tab stop; an item disabled is skipped by the arrows. */
export function Example() {
  return (
    <div class="stack">
      <ToggleGroup
        label="Disabled group"
        items={formatting}
        defaultValue={["italic"]}
        disabled
      />
      <ToggleGroup label="One disabled button" items={alignment} defaultValue={["left"]} />
      <p class="muted">
        Tab skips the first group. In the second, ArrowRight moves from Left to Right.
      </p>
    </div>
  );
}
