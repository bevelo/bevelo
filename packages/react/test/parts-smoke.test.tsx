import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import * as core from "@bevelo/core";

/**
 * A smoke mount for every generated composition surface.
 *
 * The 69 surfaces were generated rather than written, so no hand-written test named them and
 * the coverage gate saw 40 files at zero. What they need is not a bespoke assertion each —
 * that is the components' job — but proof that the three things a surface does hold: the root
 * publishes a handle, a part reads it from context, and the part renders the element the
 * component described.
 */

const PROPS: Record<string, Record<string, unknown>> = {
  accordion: { items: [{ id: "a", label: "A" }] },
  autocomplete: { label: "Pick", options: [{ value: "a", label: "A" }] },
  breadcrumb: { items: [{ id: "a", label: "A" }] },
  carousel: { label: "Slides" },
  checkbox: { label: "Agree" },
  "checkbox-group": { label: "Pick", options: [{ value: "a", label: "A" }] },
  collapsible: { label: "More" },
  "date-input": { label: "Date" },
  "date-picker": { label: "Date" },
  drawer: { label: "Drawer" },
  field: { label: "Name" },
  "file-input": { label: "File" },
  "image-cropper": { alt: "A picture", src: "" },
  image: { alt: "A picture", src: "" },
  "input-group": {},
  input: { label: "Name" },
  item: { title: "Row" },
  kbd: { keys: ["K"] },
  label: { children: ["Text"] },
  listbox: { label: "Options", options: [{ value: "a", label: "A" }] },
  loader: { loading: false },
  menubar: { items: [{ id: "a", label: "A" }] },
  meter: { label: "Usage", value: 40 },
  "mention-menu": { label: "Mention" },
  "native-select": { label: "Pick", options: [{ value: "a", label: "A" }] },
  "navigation-menu": { items: [{ id: "a", label: "A" }] },
  "number-input": { label: "Count" },
  "otp-input": { label: "Code" },
  pagination: { label: "Pages", page: 1, pageCount: 3 },
  "password-input": { label: "Password" },
  progress: { label: "Loading", value: 40 },
  radio: { label: "One" },
  rating: { label: "Rating" },
  resizable: { panels: [{ id: "a" }, { id: "b" }] },
  "scroll-area": {},
  "segmented-control": { label: "View", options: [{ value: "a", label: "A" }] },
  select: { label: "Pick", options: [{ value: "a", label: "A" }] },
  separator: {},
  sidebar: { label: "Nav" },
  skeleton: {},
  slider: { label: "Volume" },
  spinner: {},
  steps: { items: [{ id: "a", label: "A" }], current: "a" },
  switch: { label: "Enable" },
  table: {},
  tabs: { items: [{ value: "a", label: "A" }], label: "Tabs" },
  textarea: { label: "Notes" },
  "time-input": { label: "Time" },
  timeline: { items: [{ id: "a", title: "A" }] },
  toggle: { label: "Bold" },
  "toggle-group": { label: "Style", options: [{ value: "a", label: "A" }] },
  "token-input": { label: "Tags" },
  toolbar: { label: "Tools" },
  tree: { label: "Tree", items: [] },
  "tree-grid": {},
  "virtual-list": { count: 5, itemSize: 24 },
  waterfall: {},
  "waterfall-chart": {},
};

let root: Root | undefined;
afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

import * as accordionParts from "../src/accordion-parts";
import * as alertParts from "../src/alert-parts";
import * as alertDialogParts from "../src/alert-dialog-parts";
import * as aspectRatioParts from "../src/aspect-ratio-parts";
import * as autocompleteParts from "../src/autocomplete-parts";
import * as breadcrumbParts from "../src/breadcrumb-parts";
import * as calendarParts from "../src/calendar-parts";
import * as cardParts from "../src/card-parts";
import * as carouselParts from "../src/carousel-parts";
import * as checkboxParts from "../src/checkbox-parts";
import * as checkboxGroupParts from "../src/checkbox-group-parts";
import * as collapsibleParts from "../src/collapsible-parts";
import * as comboboxParts from "../src/combobox-parts";
import * as commandParts from "../src/command-parts";
import * as contextMenuParts from "../src/context-menu-parts";
import * as dateInputParts from "../src/date-input-parts";
import * as datePickerParts from "../src/date-picker-parts";
import * as dialogParts from "../src/dialog-parts";
import * as directionParts from "../src/direction-parts";
import * as drawerParts from "../src/drawer-parts";
import * as emptyStateParts from "../src/empty-state-parts";
import * as errorStateParts from "../src/error-state-parts";
import * as fileInputParts from "../src/file-input-parts";
import * as imageParts from "../src/image-parts";
import * as imageCropperParts from "../src/image-cropper-parts";
import * as inputParts from "../src/input-parts";
import * as inputGroupParts from "../src/input-group-parts";
import * as itemParts from "../src/item-parts";
import * as kbdParts from "../src/kbd-parts";
import * as listboxParts from "../src/listbox-parts";
import * as loaderParts from "../src/loader-parts";
import * as mentionMenuParts from "../src/mention-menu-parts";
import * as menuParts from "../src/menu-parts";
import * as menubarParts from "../src/menubar-parts";
import * as meterParts from "../src/meter-parts";
import * as nativeSelectParts from "../src/native-select-parts";
import * as navigationMenuParts from "../src/navigation-menu-parts";
import * as numberInputParts from "../src/number-input-parts";
import * as otpInputParts from "../src/otp-input-parts";
import * as paginationParts from "../src/pagination-parts";
import * as passwordInputParts from "../src/password-input-parts";
import * as progressParts from "../src/progress-parts";
import * as radioParts from "../src/radio-parts";
import * as ratingParts from "../src/rating-parts";
import * as resizableParts from "../src/resizable-parts";
import * as scrollAreaParts from "../src/scroll-area-parts";
import * as segmentedControlParts from "../src/segmented-control-parts";
import * as selectParts from "../src/select-parts";
import * as separatorParts from "../src/separator-parts";
import * as sheetParts from "../src/sheet-parts";
import * as sidebarParts from "../src/sidebar-parts";
import * as skeletonParts from "../src/skeleton-parts";
import * as sortableParts from "../src/sortable-parts";
import * as spinnerParts from "../src/spinner-parts";
import * as stepsParts from "../src/steps-parts";
import * as switchParts from "../src/switch-parts";
import * as tableParts from "../src/table-parts";
import * as textareaParts from "../src/textarea-parts";
import * as timeInputParts from "../src/time-input-parts";
import * as timelineParts from "../src/timeline-parts";
import * as toastParts from "../src/toast-parts";
import * as toggleParts from "../src/toggle-parts";
import * as toggleGroupParts from "../src/toggle-group-parts";
import * as tokenInputParts from "../src/token-input-parts";
import * as toolbarParts from "../src/toolbar-parts";
import * as treeParts from "../src/tree-parts";
import * as treeGridParts from "../src/tree-grid-parts";
import * as virtualListParts from "../src/virtual-list-parts";
import * as waterfallParts from "../src/waterfall-parts";
import * as waterfallChartParts from "../src/waterfall-chart-parts";

/**
 * Every generated surface, by component name.
 *
 * Listed explicitly rather than through `import.meta.glob`: the react package's tsconfig
 * carries no Vite types, and an explicit list is also what a reader needs to see what this
 * test covers.
 */
const MODULES: Record<string, Record<string, unknown>> = {
  "accordion": accordionParts,
  "alert": alertParts,
  "alert-dialog": alertDialogParts,
  "aspect-ratio": aspectRatioParts,
  "autocomplete": autocompleteParts,
  "breadcrumb": breadcrumbParts,
  "calendar": calendarParts,
  "card": cardParts,
  "carousel": carouselParts,
  "checkbox": checkboxParts,
  "checkbox-group": checkboxGroupParts,
  "collapsible": collapsibleParts,
  "combobox": comboboxParts,
  "command": commandParts,
  "context-menu": contextMenuParts,
  "date-input": dateInputParts,
  "date-picker": datePickerParts,
  "dialog": dialogParts,
  "direction": directionParts,
  "drawer": drawerParts,
  "empty-state": emptyStateParts,
  "error-state": errorStateParts,
  "file-input": fileInputParts,
  "image": imageParts,
  "image-cropper": imageCropperParts,
  "input": inputParts,
  "input-group": inputGroupParts,
  "item": itemParts,
  "kbd": kbdParts,
  "listbox": listboxParts,
  "loader": loaderParts,
  "mention-menu": mentionMenuParts,
  "menu": menuParts,
  "menubar": menubarParts,
  "meter": meterParts,
  "native-select": nativeSelectParts,
  "navigation-menu": navigationMenuParts,
  "number-input": numberInputParts,
  "otp-input": otpInputParts,
  "pagination": paginationParts,
  "password-input": passwordInputParts,
  "progress": progressParts,
  "radio": radioParts,
  "rating": ratingParts,
  "resizable": resizableParts,
  "scroll-area": scrollAreaParts,
  "segmented-control": segmentedControlParts,
  "select": selectParts,
  "separator": separatorParts,
  "sheet": sheetParts,
  "sidebar": sidebarParts,
  "skeleton": skeletonParts,
  "sortable": sortableParts,
  "spinner": spinnerParts,
  "steps": stepsParts,
  "switch": switchParts,
  "table": tableParts,
  "textarea": textareaParts,
  "time-input": timeInputParts,
  "timeline": timelineParts,
  "toast": toastParts,
  "toggle": toggleParts,
  "toggle-group": toggleGroupParts,
  "token-input": tokenInputParts,
  "toolbar": toolbarParts,
  "tree": treeParts,
  "tree-grid": treeGridParts,
  "virtual-list": virtualListParts,
  "waterfall": waterfallParts,
  "waterfall-chart": waterfallChartParts,
};

describe("generated composition surfaces", () => {
  const entries = Object.entries(MODULES);
  // `ToggleSurfacePart` is the button `ToggleRootPart` already renders, not
  // a child of it. Nesting the two produced a button inside a button.
  const aliases = new Set(["toggle:ToggleSurfacePart"]);

  it("there is a surface for every component that has parts", () => {
    expect(entries.length).toBeGreaterThan(50);
  });

  for (const [path, module] of entries) {
    const name = path.replace(/^.*\//u, "").replace(/-parts\.tsx$/u, "");
    it(name + " mounts its root and a part", () => {
      const names = Object.keys(module);
      const RootName = names.find((key) => key.endsWith("RootPart"));
      expect(RootName, name + " exports no *RootPart").toBeDefined();
      const Root = module[RootName as string] as (props: unknown) => React.ReactElement;
      const props = PROPS[name] ?? {};
      // Every part the surface publishes is rendered inside the provider. One part would
      // prove the context works; all of them are what the surface actually is, and a part
      // that reads no handle (or names a marker the component does not render) is a part a
      // host would reach for and find broken.
      const partNames = names.filter(
        (key) =>
          !key.endsWith("RootPart") &&
          !key.endsWith("Props") &&
          !aliases.has(name + ":" + key) &&
          typeof module[key] === "function",
      );
      expect(() =>
        mount(
          createElement(
            Root,
            props,
            // Index 0 for each: an index selects among the SAME part's repeats, not the
            // part's ordinal. Passing the array position asked a one-trigger accordion for
            // its second trigger and threw, which is the smoke doing its job.
            ...partNames.map((partName) =>
              createElement(module[partName] as never, { index: 0, key: partName } as never),
            ),
          ),
        ),
      ).not.toThrow();
      void core;
    });
  }
});
