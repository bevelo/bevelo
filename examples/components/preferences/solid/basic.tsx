// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// The Solid port of components/preferences/react/basic.tsx (preferences-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createAttributePreference } from "@bevelo/core";
import { Preferences, SegmentedControl, usePreference } from "@bevelo/solid";
import type { SegmentedItem } from "@bevelo/core";

const view = createAttributePreference({
  key: "bevelo-docs-files-view",
  attribute: "data-view",
  values: ["list", "grid"],
  defaultValue: "list",
});

const files = [
  { name: "Q3 roadmap.pdf", detail: "2.4 MB" },
  { name: "Launch checklist.md", detail: "12 KB" },
  { name: "Offsite photos", detail: "24 items" },
  { name: "Brand assets.zip", detail: "18 MB" },
];

const items: readonly SegmentedItem[] = [
  { value: "list", label: "List" },
  { value: "grid", label: "Grid" },
];

/** The preference writes data-view; the stylesheet turns the list into rows or a grid. */
export function Example() {
  const state = usePreference(view);
  return (
    <Preferences preferences={[view]}>
      <div data-slot="stack">
        <SegmentedControl
          label="View"
          value={state()}
          items={items}
          onChange={(next) => {
            if (next === "list" || next === "grid") {
              view.set(next);
            }
          }}
        />
        <ul data-slot="files" aria-label="Files">
          {files.map((file) => (
            <li>
              <span>{file.name}</span>
              <span data-slot="hint">{file.detail}</span>
            </li>
          ))}
        </ul>
      </div>
    </Preferences>
  );
}
