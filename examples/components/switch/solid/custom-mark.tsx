// The Solid port of components/switch/react/custom-mark.tsx (switch-custom-mark): the same
// props and visible behaviour, using @bevelo/solid.
import { icon } from "@bevelo/icons";
import { Switch } from "@bevelo/solid";

/** indicator replaces the thumb: sun for off, moon for on, one aria-hidden slot. */
export function Example() {
  const stateMark = (name: "sun" | "moon", state: "on" | "off") => {
    const base = icon(name);
    return { ...base, attrs: { ...base.attrs, "data-mark": state } };
  };
  const mark = [stateMark("sun", "off"), stateMark("moon", "on")];
  return (
    <div class="stack">
      <div class="row">
        <Switch label="Night shift" indicator={mark} />
        <Switch label="Bedtime mode" defaultChecked indicator={mark} />
      </div>
      <p class="muted">
        Off shows the sun, on shows the moon, and the mark travels with the thumb. Its wrapper is
        aria-hidden, so a switch is read as its label plus its state.
      </p>
    </div>
  );
}
