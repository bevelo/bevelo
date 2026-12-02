// The Solid port of components/radio/react/custom-marks.tsx (radio-custom-marks): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { icon } from "@bevelo/icons";
import { Radio } from "@bevelo/solid";

const themes = [
  { value: "light", label: "Light", icon: [icon("sun")] },
  { value: "dark", label: "Dark", icon: [icon("moon")] },
  { value: "system", label: "System", icon: [icon("monitor")] },
];

/** indicator and item icons are aria-hidden slots; labels still name the radios. */
export function Example() {
  const [value, setValue] = createSignal("light");
  return (
    <div class="stack">
      <Radio
        label="Theme"
        value={value()}
        items={themes}
        indicator={[icon("check")]}
        onChange={setValue}
      />
      <p class="muted" data-log>selected: {value()}</p>
      <p class="muted">
        The check is the group's mark; the sun, moon and monitor are each item's icon. Both
        are aria-hidden, so Light, Dark and System remain the accessible names.
      </p>
    </div>
  );
}
