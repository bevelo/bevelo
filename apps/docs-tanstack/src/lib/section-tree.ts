import type { Folder, Item, Node, Root } from "fumadocs-core/page-tree";
import { source } from "./source";

// The component sidebar groups 61 components by the job they do. The table is
// written here, once, because a family is an editorial decision a component
// cannot derive; a component the table does not name falls into "More" instead
// of disappearing from the sidebar.
const familyTable = {
  forms: [
    "autocomplete",
    "button",
    "button-group",
    "checkbox",
    "checkbox-group",
    "color-picker",
    "combobox",
    "field",
    "file-input",
    "image-cropper",
    "input",
    "label",
    "listbox",
    "number-input",
    "otp-input",
    "password-input",
    "radio",
    "segmented-control",
    "select",
    "slider",
    "switch",
    "textarea",
    "toggle",
    "toggle-group",
    "token-input",
  ],
  overlays: [
    "alert-dialog",
    "command",
    "dialog",
    "drawer",
    "hover-card",
    "menu",
    "menubar",
    "popover",
    "toast",
    "tooltip",
    "trigger-menu",
  ],
  collections: [
    "accordion",
    "carousel",
    "collapsible",
    "sortable",
    "table",
    "tree",
    "tree-grid",
    "virtual-list",
    "waterfall",
  ],
  navigation: ["navigation-menu", "pagination", "tabs", "toolbar"],
  date: ["calendar", "date-input", "date-picker", "time-input"],
  data: ["avatar", "meter", "progress", "rating", "timeline"],
  layout: ["resizable", "scroll-area", "separator"],
} as const;

export type FamilyId = keyof typeof familyTable;

/** A family's sidebar heading, in the order the sidebar shows them. */
const familyLabels: Record<FamilyId, string> = {
  forms: "Forms",
  overlays: "Overlays",
  collections: "Collections",
  navigation: "Navigation",
  date: "Dates",
  data: "Data",
  layout: "Layout",
};

export const familyIds = Object.keys(familyTable) as FamilyId[];

const familyOf = new Map<string, FamilyId>(
  familyIds.flatMap((family) => familyTable[family].map((component) => [component, family] as [string, FamilyId])),
);

/** The family a component belongs to, or undefined when the table omits it. */
export function componentFamily(component: string): FamilyId | undefined {
  return familyOf.get(component);
}

/** Every family and its components, in the order the sidebar shows them. */
export function families(): { id: FamilyId; label: string; components: readonly string[] }[] {
  return familyIds.map((id) => ({ id, label: familyLabels[id], components: familyTable[id] }));
}

// Every framework section's components folder is "/docs/<framework>/components";
// the family grouping applies to all of them, not only React's.
const COMPONENTS_HOME = /^\/docs\/[^/]+\/components$/;

function groupComponents(folder: Folder, home: string): Folder {
  const groups = new Map<string, Item[]>();
  const remainder: Item[] = [];
  // The folder's own page can be its index or, when meta.json lists "index"
  // like the generated components folder does, a normal child; both land in
  // the same place once the children are families.
  const indexPage =
    folder.index?.url === home
      ? folder.index
      : folder.children.find((child): child is Item => child.type === "page" && child.url === home);
  for (const child of folder.children) {
    if (child.type !== "page") {
      continue;
    }
    const component = child.url.startsWith(home + "/")
      ? child.url.slice(home.length + 1)
      : undefined;
    const family = component === undefined ? undefined : componentFamily(component);
    if (family === undefined) {
      if (child !== indexPage) {
        remainder.push(child);
      }
      continue;
    }
    const items = groups.get(family) ?? [];
    items.push(child);
    groups.set(family, items);
  }
  const folders: Folder[] = familyIds.flatMap((id) => {
    const children = groups.get(id);
    return children === undefined
      ? []
      : [{ type: "folder", name: familyLabels[id], defaultOpen: true, children }];
  });
  if (remainder.length > 0) {
    folders.push({ type: "folder", name: "More", defaultOpen: true, children: remainder });
  }
  const index = indexPage ?? folder.index;
  return index === undefined ? { ...folder, children: folders } : { ...folder, index, children: folders };
}

function groupNode(node: Node): Node {
  if (node.type !== "folder") {
    return node;
  }
  const home = [node.index?.url, ...node.children.flatMap((child) => (child.type === "page" ? [child.url] : []))].find(
    (url) => url !== undefined && COMPONENTS_HOME.test(url),
  );
  const grouped = home === undefined ? node : groupComponents(node, home);
  return { ...grouped, children: grouped.children.map(groupNode) };
}

/** The docs sidebar, with the component folder split into families. */
export function docsTree(): Root {
  const tree = source.getPageTree();
  return { ...tree, children: tree.children.map(groupNode) };
}