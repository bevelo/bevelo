// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { createAttributePreference } from "@bevelo/core";
import "@bevelo/web/preferences";
import "@bevelo/web/elements/toggle";
import { log } from "../../../mount/web-log";
import type { UiPreferencesElement } from "@bevelo/web";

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

const choices = ["list", "grid"] as const;

export function mount(root: HTMLElement) {
  root.innerHTML = `
    <bevelo-preferences>
      <div data-slot="stack">
        <div data-slot="controls" role="group" aria-label="View">
          <bevelo-toggle label="List"></bevelo-toggle>
          <bevelo-toggle label="Grid"></bevelo-toggle>
        </div>
        <ul data-slot="files" aria-label="Files">
          ${files
            .map(
              (file) =>
                `<li><span>${file.name}</span><span data-slot="hint">${file.detail}</span></li>`,
            )
            .join("")}
        </ul>
      </div>
    </bevelo-preferences>
  `;

  const preferences = root.querySelector("bevelo-preferences") as UiPreferencesElement;
  preferences.preferences = [view];
  const toggles = [...root.querySelectorAll("bevelo-toggle")] as (HTMLElement & {
    pressed: boolean;
  })[];

  const update = () => {
    const current = view.get();
    toggles.forEach((toggle, index) => {
      toggle.pressed = current === choices[index];
    });
  };
  const choose = (index: number) => (event: Event) => {
    const pressed = (event as CustomEvent).detail as boolean;
    if (!pressed) {
      return;
    }
    const next = choices[index]!;
    view.set(next);
    log(root, "Saved the " + next + " view");
  };

  const stops = toggles.map((toggle, index) => {
    const listener = choose(index);
    toggle.addEventListener("bevelo-change", listener);
    return () => toggle.removeEventListener("bevelo-change", listener);
  });
  const stop = view.subscribe(update);
  update();

  return () => {
    stop();
    stops.forEach((each) => each());
    preferences.preferences = [];
  };
}
