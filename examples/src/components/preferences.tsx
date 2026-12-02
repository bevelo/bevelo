// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { createAttributePreference } from "@bevelo/core";
import { SegmentedControl } from "@bevelo/react";
import { Preferences, usePreference } from "@bevelo/react/preferences";
import type { ComponentDoc } from "../types";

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

export const doc: ComponentDoc = {
  name: "preferences",
  title: "Preferences",
  description:
    "A remembered choice written to a data-* attribute, so your stylesheet — not your components — decides what it looks like. Global preferences land on <html>; local ones land on the Preferences element itself, which renders as display: contents.",
  examples: [
    {
      id: "preferences-basic",
      title: "A view switcher that survives reloads",
      description:
        "The SegmentedControl writes the preference; Preferences keeps data-view on the wrapper, and the stylesheet turns the same list into rows or a grid. Reload and the last choice is already painted.",
      render() {
        const current = usePreference(view);
        return (
          <Preferences preferences={[view]}>
            <div data-slot="stack">
              <SegmentedControl
                label="View"
                value={current}
                items={[
                  { value: "list", label: "List" },
                  { value: "grid", label: "Grid" },
                ]}
                onChange={(next) => view.set(next as "list" | "grid")}
              />
              <ul data-slot="files" aria-label="Files">
                {files.map((file) => (
                  <li key={file.name}>
                    <span>{file.name}</span>
                    <span data-slot="hint">{file.detail}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Preferences>
        );
      },
    },
  ],
};
