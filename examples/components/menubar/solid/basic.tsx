// The Solid port of components/menubar/react/basic.tsx (menubar-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Menubar } from "@bevelo/solid";
import type { MenubarItem } from "@bevelo/core";

const items: readonly MenubarItem[] = [
  { value: "file", label: "File" },
  { value: "edit", label: "Edit" },
  { value: "view", label: "View" },
];

/** The bar reports intent; the host owns which menu the popup shows. */
export function Example() {
  const [expanded, setExpanded] = createSignal("");
  const [log, setLog] = createSignal("nothing reported yet");
  return (
    <div class="stack">
      <Menubar
        label="Editor"
        items={items}
        expanded={expanded()}
        onMenuOpen={(value) => {
          setExpanded(value);
          setLog("open requested: " + value);
        }}
        onMenuClose={() => {
          setExpanded("");
          setLog("close requested");
        }}
      />
      <p data-log class="muted">{log()}</p>
      <p class="muted">expanded: {expanded() === "" ? "none" : expanded()}</p>
    </div>
  );
}
