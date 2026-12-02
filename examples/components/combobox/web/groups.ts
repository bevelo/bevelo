// The web version of components/combobox/react/groups.tsx: the host's own
// markup, wired by <bevelo-combobox-root>, with rows in labelled groups and
// separators between them.

import "@bevelo/web/elements/combobox";
import { log } from "../../../mount/web-log";

const timezones = [
  {
    label: "Americas",
    items: [
      { value: "America/New_York", label: "New York" },
      { value: "America/Chicago", label: "Chicago" },
      { value: "America/Denver", label: "Denver" },
      { value: "America/Los_Angeles", label: "Los Angeles" },
      { value: "America/Sao_Paulo", label: "São Paulo" },
    ],
  },
  {
    label: "Europe",
    items: [
      { value: "Europe/London", label: "London" },
      { value: "Europe/Paris", label: "Paris" },
      { value: "Europe/Berlin", label: "Berlin" },
      { value: "Europe/Madrid", label: "Madrid" },
    ],
  },
  {
    label: "Asia & Pacific",
    items: [
      { value: "Asia/Tokyo", label: "Tokyo" },
      { value: "Asia/Singapore", label: "Singapore" },
      { value: "Asia/Kolkata", label: "Kolkata" },
      { value: "Australia/Sydney", label: "Sydney" },
    ],
  },
];

function element(tag: string, attributes: Record<string, string>, ...children: (Node | string)[]): HTMLElement {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

export function mount(root: HTMLElement) {
  const list = element("div", { "data-part": "list" });
  timezones.forEach((group, index) => {
    if (index > 0) list.append(element("div", { "data-part": "separator" }));
    list.append(
      element(
        "div",
        { "data-part": "group" },
        element("div", { "data-part": "label", "data-scope": "group" }, group.label),
        ...group.items.map((item) =>
          element(
            "div",
            { "data-part": "option", "data-value": item.value, "data-label": item.label },
            item.label,
            element("span", { "data-part": "indicator", "aria-hidden": "true" }, "✓"),
          ),
        ),
      ),
    );
  });
  const combobox = element(
    "bevelo-combobox-root",
    {},
    element(
      "div",
      { "data-slot": "stack" },
      element("label", { "data-part": "label" }, "Timezone"),
      element(
        "div",
        { "data-slot": "row" },
        element("input", { "data-part": "input", placeholder: "Search cities…" }),
        element("button", { type: "button", "data-part": "trigger", "aria-label": "Show timezones" }, "▾"),
      ),
    ),
    element("div", { "data-part": "content" }, element("div", { "data-part": "empty" }, "No cities found."), list),
  );
  combobox.addEventListener("bevelo-change", (event) => {
    const [value] = (event as CustomEvent<[string | undefined]>).detail;
    log(root, "value: " + (value ?? "cleared"));
  });
  root.append(combobox);
}
