// The Solid port of components/checkbox/react/indeterminate.tsx (checkbox-indeterminate): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Checkbox } from "@bevelo/solid";

const permissions = ["Read", "Write", "Admin"] as const;

/** The parent mirrors its children; each child edits one entry of the set. */
export function Example() {
  const [selected, setSelected] = createSignal<string[]>(["Read"]);
  const all = () => selected().length === permissions.length;
  const mixed = () => selected().length > 0 && !all();
  return (
    <div class="stack">
      <Checkbox
        label="All permissions"
        checked={all()}
        indeterminate={mixed()}
        onChange={(checked) => setSelected(checked ? [...permissions] : [])}
      />
      <div class="stack">
        {permissions.map((permission) => (
          <Checkbox
            label={permission}
            checked={selected().includes(permission)}
            onChange={(checked) =>
              setSelected((current) =>
                checked ? [...current, permission] : current.filter((entry) => entry !== permission),
              )
            }
          />
        ))}
      </div>
      <p class="muted" data-log>
        {selected().length} of {permissions.length} selected
      </p>
    </div>
  );
}
