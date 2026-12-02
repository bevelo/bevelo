// The Solid port of components/toggle-group/react/vertical-rtl.tsx (toggle-group-vertical-rtl): the same
// props and visible behaviour, using @bevelo/solid.
import { ToggleGroup } from "@bevelo/solid";

const formatting = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];

/** Vertical moves on the up/down pair; RTL swaps the horizontal pair. */
export function Example() {
  return (
    <div class="row">
      <ToggleGroup
        label="Vertical formatting"
        orientation="vertical"
        items={formatting}
        defaultValue={["bold"]}
      />
      <div dir="rtl">
        <ToggleGroup
          label="Formatting, right to left"
          items={formatting}
          defaultValue={["underline"]}
        />
      </div>
    </div>
  );
}
