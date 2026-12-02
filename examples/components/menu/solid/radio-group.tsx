// The Solid port of components/menu/react/radio-group.tsx: two radio groups
// whose choice is the host's, reported through the menu's `onChange`.
import { createSignal } from "solid-js";
import { Menu } from "@bevelo/solid";
import type { MenuItem } from "@bevelo/core";

const POSITIONS = ["Top", "Bottom", "Right"];
const DENSITIES = ["Compact", "Comfortable"];

const radios = (options: readonly string[], current: string): MenuItem[] =>
  options.map((option) => ({
    id: option.toLowerCase(),
    label: option,
    kind: "radio",
    checked: option.toLowerCase() === current,
  }));

export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  const [position, setPosition] = createSignal("bottom");
  const [density, setDensity] = createSignal("comfortable");
  const [log, setLog] = createSignal("nothing chosen yet");
  const items = (): MenuItem[] => [
    { id: "position", label: "Position", kind: "group", children: radios(POSITIONS, position()) },
    { id: "separator", label: "", kind: "separator" },
    { id: "density", label: "Density", kind: "group", children: radios(DENSITIES, density()) },
  ];
  const changed = (value: string): void => {
    if (POSITIONS.some((option) => option.toLowerCase() === value)) {
      setPosition(value);
      setLog(`Panel at the ${value}`);
    } else {
      setDensity(value);
      setLog(`${value} density`);
    }
  };
  return (
    <div class="stack">
      <div class="row">
        <button ref={trigger} type="button" onClick={() => setOpen((current) => !current)}>
          Panel
        </button>
      </div>
      <Menu
        open={open()}
        label="Panel"
        anchor={() => trigger}
        items={items()}
        onOpenChange={(next) => setOpen(next)}
        onChange={changed}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
