// The frameworks the docs can describe, and nothing that touches the filesystem:
// the Open Graph route imports this, and it must not drag the example reader
// (or the TypeScript parser it uses) into a request-time server bundle.

export const frameworks = [
  { id: "react", label: "React", folder: "react", extension: "tsx", language: "tsx" },
  { id: "vue", label: "Vue", folder: "vue", extension: "vue", language: "vue" },
  { id: "solid", label: "Solid", folder: "solid", extension: "tsx", language: "tsx" },
  { id: "svelte", label: "Svelte", folder: "svelte", extension: "svelte", language: "svelte" },
] as const;

export type FrameworkId = (typeof frameworks)[number]["id"];

export const frameworkIds: FrameworkId[] = frameworks.map((framework) => framework.id);

export function isFramework(value: string): value is FrameworkId {
  return (frameworkIds as string[]).includes(value);
}

export function frameworkLabel(id: FrameworkId): string {
  return frameworks.find((framework) => framework.id === id)?.label ?? id;
}

// The curated set examples/scripts/generate-framework-examples.mjs writes Vue,
// Solid and Svelte files for; the framework pages compare these side by side.
export const curatedComponents = [
  "accordion",
  "alert-dialog",
  "autocomplete",
  "avatar",
  "button",
  "button-group",
  "calendar",
  "carousel",
  "checkbox",
  "checkbox-group",
  "collapsible",
  "color-picker",
  "combobox",
  "command",
  "date-input",
  "date-picker",
  "dialog",
  "drawer",
  "field",
  "file-input",
  "hover-card",
  "image-cropper",
  "input",
  "label",
  "listbox",
  "menu",
  "menubar",
  "meter",
  "navigation-menu",
  "number-input",
  "otp-input",
  "pagination",
  "password-input",
  "popover",
  "progress",
  "radio",
  "rating",
  "resizable",
  "scroll-area",
  "segmented-control",
  "select",
  "separator",
  "slider",
  "sortable",
  "switch",
  "table",
  "tabs",
  "textarea",
  "time-input",
  "timeline",
  "toast",
  "toggle",
  "toggle-group",
  "token-input",
  "toolbar",
  "tooltip",
  "tree",
  "tree-grid",
  "trigger-menu",
  "virtual-list",
  "waterfall",
];
