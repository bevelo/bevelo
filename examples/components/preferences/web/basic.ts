import { createAttributePreference } from "@ui-kit/core";
import "@ui-kit/web/preferences";
import "@ui-kit/web/elements/toggle";
import { log } from "../../../mount/web-log";
import type { UiPreferencesElement } from "@ui-kit/web";

const view = createAttributePreference({
  key: "ui-kit-docs-files-view",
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
    <ui-preferences>
      <div data-slot="stack">
        <div data-slot="controls" role="group" aria-label="View">
          <ui-toggle label="List"></ui-toggle>
          <ui-toggle label="Grid"></ui-toggle>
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
    </ui-preferences>
  `;

  const preferences = root.querySelector("ui-preferences") as UiPreferencesElement;
  preferences.preferences = [view];
  const toggles = [...root.querySelectorAll("ui-toggle")] as (HTMLElement & {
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
    toggle.addEventListener("ui-change", listener);
    return () => toggle.removeEventListener("ui-change", listener);
  });
  const stop = view.subscribe(update);
  update();

  return () => {
    stop();
    stops.forEach((each) => each());
    preferences.preferences = [];
  };
}
