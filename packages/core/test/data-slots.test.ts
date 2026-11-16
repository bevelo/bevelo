// The compatibility alias layer: every element our components create that plays a
// reference part's role also carries `data-slot` with the reference's own name.
//
// Why a second namespace: the reference's example stylesheets select
// `[data-slot="avatar-image"]` and friends. We ported those stylesheets, not the
// reference's DOM, so the port needs the reference's names on the elements we
// already render. `data-part` is our contract and is unchanged; `data-slot` is
// only the name a stylesheet reads.
//
// This file is the mapping table in executable form: component -> the reference
// slot names it supplies -> the element that answers to each name. A name is here
// only because an element already existed for it; the reference slots our DOM
// cannot supply are recorded in the spec's report and deliberately not invented.
//
// Outside the reference's vocabulary, `data-slot="content"` marks a host content
// slot (see slots.test.ts). It is filtered out below: the reference never emits
// that name, so it is not part of this mapping.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { layerRoot } from "../src/platform";
import { flush } from "../src/signal";

import { accordion } from "../src/components/accordion";
import { alertDialog } from "../src/components/alert-dialog";
import { autocomplete } from "../src/components/autocomplete";
import { avatar } from "../src/components/avatar";
import { button } from "../src/components/button";
import { calendar } from "../src/components/calendar";
import { carousel } from "../src/components/carousel";
import { checkbox } from "../src/components/checkbox";
import { checkboxGroup } from "../src/components/checkbox-group";
import { collapsible } from "../src/components/collapsible";
import { colorPicker } from "../src/components/color-picker";
import { combobox } from "../src/components/combobox";
import { command } from "../src/components/command";
import { dateInput } from "../src/components/date-input";
import { datePicker } from "../src/components/date-picker";
import { dialog } from "../src/components/dialog";
import { drawer } from "../src/components/drawer";
import { field } from "../src/components/field";
import { fileInput } from "../src/components/file-input";
import { hoverCard } from "../src/components/hover-card";
import { imageCropper } from "../src/components/image-cropper";
import { input } from "../src/components/input";
import { label } from "../src/components/label";
import { listbox } from "../src/components/listbox";
import { menu } from "../src/components/menu";
import { menubar } from "../src/components/menubar";
import { meter } from "../src/components/meter";
import { navigationMenu } from "../src/components/navigation-menu";
import { numberInput } from "../src/components/number-input";
import { otpInput } from "../src/components/otp-input";
import { pagination } from "../src/components/pagination";
import { passwordInput } from "../src/components/password-input";
import { popover } from "../src/components/popover";
import { progress } from "../src/components/progress";
import { radio } from "../src/components/radio";
import { rating } from "../src/components/rating";
import { resizable } from "../src/components/resizable";
import { scrollArea } from "../src/components/scroll-area";
import { segmentedControl } from "../src/components/segmented-control";
import { select } from "../src/components/select";
import { separator } from "../src/components/separator";
import { slider } from "../src/components/slider";
import { switch as switchControl } from "../src/components/switch";
import { tabs } from "../src/components/tabs";
import { textarea } from "../src/components/textarea";
import { timeInput } from "../src/components/time-input";
import { timeline } from "../src/components/timeline";
import { toast } from "../src/components/toast";
import { toggle } from "../src/components/toggle";
import { toggleGroup } from "../src/components/toggle-group";
import { tokenInput } from "../src/components/token-input";
import { toolbar } from "../src/components/toolbar";
import { tooltip } from "../src/components/tooltip";
import { tree } from "../src/components/tree";
import { waterfall } from "../src/components/waterfall";
import { waterfallChart } from "../src/components/waterfall-chart";

/** What every component instance offers, whatever its api says. */
interface Instance {
  readonly element: HTMLElement;
  readonly api?: unknown;
  dispose(): void;
}

/** One reference slot name and the element that answers to it. */
interface Slot {
  /** The reference's name, exactly as its stylesheet writes it. */
  readonly slot: string;
  /** The tag the element must have, because that is what the role needs. */
  readonly tag: string;
  /** Our own part hook on the same element, proving no new node was made. */
  readonly part?: string;
  /** A role or aria hook, where that is what identifies the element. */
  readonly hook?: readonly [string, string];
  /** How many elements carry the name; omitted means "at least one". */
  readonly count?: number;
}

interface Variant<O> {
  readonly options: O;
  /** Reaches parts that only exist in an open state, before the DOM is read. */
  readonly open?: (instance: Instance) => void;
  readonly slots: readonly Slot[];
}

interface RunnableCase {
  readonly component: string;
  run(): void;
}

/** The `data-slot` values core reserves for host content, not reference parts. */
const HOST_SLOT_HOOKS: ReadonlySet<string> = new Set(["content", "panel-content"]);

const instances: Instance[] = [];

/**
 * Declares one component's mapping. The closure keeps each component's own option
 * type checked here, while the table below stays one list of names.
 */
function define<O>(
  entry: {
    readonly component: string;
    readonly mount: (options: O) => Instance;
    readonly variants: readonly Variant<O>[];
  },
): RunnableCase {
  return {
    component: entry.component,
    run() {
      for (const variant of entry.variants) {
        const instance = entry.mount(variant.options);
        instances.push(instance);
        if (instance.element.parentElement === null) {
          document.body.append(instance.element);
        }
        flush();
        variant.open?.(instance);
        flush();

        // The exact set of reference names this variant renders. A name missing
        // means an element lost its alias; an extra name means one was invented.
        const present = new Set<string>();
        for (const element of document.querySelectorAll("[data-slot]")) {
          const name = element.getAttribute("data-slot");
          // Core's own host-content hooks are not reference names: "content" is
          // the content slot (slots.test.ts) and "panel-content" the panel slot
          // (panel-slots.test.ts). Everything else has to be a mapped name.
          if (name !== null && !HOST_SLOT_HOOKS.has(name)) {
            present.add(name);
          }
        }
        const expected = variant.slots.map((slot) => slot.slot);
        expect([...present].sort()).toEqual([...new Set(expected)].sort());

        for (const slot of variant.slots) {
          const elements = [
            ...document.querySelectorAll(`[data-slot="${slot.slot}"]`),
          ];
          if (slot.count === undefined) {
            expect(elements.length).toBeGreaterThanOrEqual(1);
          } else {
            expect(elements.length).toBe(slot.count);
          }
          const element = elements[0];
          if (element === undefined) {
            throw new Error(`[${slot.slot}] rendered no element`);
          }
          expect(element.tagName.toLowerCase()).toBe(slot.tag);
          if (slot.part !== undefined) {
            expect(element.getAttribute("data-part")).toBe(slot.part);
          }
          if (slot.hook !== undefined) {
            expect(element.getAttribute(slot.hook[0])).toBe(slot.hook[1]);
          }
        }

        layerRoot().replaceChildren();
        document.body.innerHTML = "";
      }
    },
  };
}

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  // The portal root is cached across mounts, so wiping the body alone would keep
  // a previous test's portalled panels inside it.
  layerRoot().replaceChildren();
  document.body.innerHTML = "";
});

/** Opens through the component's own api, where a part only exists when open. */
const open = (instance: Instance): void => {
  const api = instance.api as { open?: () => void } | undefined;
  api?.open?.();
};

const cases: readonly RunnableCase[] = [
  define({
    component: "accordion",
    mount: accordion,
    variants: [
      {
        options: {
          items: [
            { value: "one", label: "One", content: ["Body"] },
            { value: "two", label: "Two" },
          ],
          defaultValue: ["one"],
        },
        slots: [
          { slot: "accordion", tag: "div" },
          { slot: "accordion-item", tag: "div", count: 2 },
          { slot: "accordion-header", tag: "h3", count: 2 },
          { slot: "accordion-trigger", tag: "button", count: 2 },
          { slot: "accordion-panel", tag: "div", hook: ["role", "region"] },
        ],
      },
    ],
  }),
  define({
    component: "alert-dialog",
    mount: alertDialog,
    variants: [
      {
        options: { open: true, description: "Are you sure?" },
        slots: [
          { slot: "alert-dialog-content", tag: "div", hook: ["role", "alertdialog"] },
          { slot: "alert-dialog-backdrop", tag: "div" },
          { slot: "alert-dialog-description", tag: "p", part: "description" },
          // Cancel is the family's visible way out, so it is the close part.
          { slot: "alert-dialog-close", tag: "button", part: "cancel" },
          { slot: "alert-dialog-title", tag: "h2", part: "title" },
        ],
      },
    ],
  }),
  define({
    component: "autocomplete",
    mount: autocomplete,
    variants: [
      {
        options: { options: ["alpha", "beta"], label: "Search" },
        open,
        slots: [
          { slot: "autocomplete", tag: "div", part: "root" },
          { slot: "autocomplete-input", tag: "input", part: "input" },
          { slot: "autocomplete-content", tag: "div", part: "popup" },
          { slot: "autocomplete-list", tag: "div", hook: ["role", "listbox"] },
          { slot: "autocomplete-item", tag: "div", part: "option", count: 2 },
          { slot: "autocomplete-item-text", tag: "span", count: 2 },
        ],
      },
    ],
  }),
  define({
    component: "avatar",
    mount: avatar,
    variants: [
      {
        options: { name: "Ada Lovelace" },
        slots: [
          { slot: "avatar", tag: "div", part: "avatar" },
          { slot: "avatar-fallback", tag: "span", part: "initials" },
        ],
      },
      {
        options: { src: "/ada.png", name: "Ada Lovelace" },
        slots: [
          { slot: "avatar", tag: "div", part: "avatar" },
          { slot: "avatar-image", tag: "img", part: "image" },
        ],
      },
    ],
  }),
  define({
    component: "button",
    mount: button,
    variants: [
      {
        options: { label: "Save" },
        slots: [{ slot: "button", tag: "button" }],
      },
    ],
  }),
  define({
    component: "calendar",
    mount: calendar,
    variants: [
      {
        options: {},
        slots: [
          { slot: "calendar-grid", tag: "div", hook: ["role", "grid"] },
          { slot: "calendar-weekdays", tag: "div" },
          { slot: "calendar-weekday", tag: "div", count: 7 },
          { slot: "calendar-week", tag: "div" },
          { slot: "calendar-day", tag: "div", hook: ["role", "gridcell"] },
        ],
      },
    ],
  }),
  define({
    component: "carousel",
    mount: carousel,
    variants: [
      {
        options: { slideCount: 2, autoplayMs: 1000, children: ["One", "Two"] },
        slots: [
          { slot: "carousel", tag: "div", part: "region", hook: ["role", "region"] },
          { slot: "carousel-viewport", tag: "div", part: "viewport" },
          { slot: "carousel-content", tag: "div", part: "track" },
          { slot: "carousel-item", tag: "div", part: "slide", count: 2 },
          { slot: "carousel-previous", tag: "button", part: "previous" },
          { slot: "carousel-next", tag: "button", part: "next" },
          { slot: "carousel-play-toggle", tag: "button", part: "autoplay" },
          { slot: "carousel-indicator-group", tag: "div", part: "dots" },
          { slot: "carousel-indicator", tag: "button", part: "dot", count: 2 },
          { slot: "tile", tag: "div", part: "tile" },
          { slot: "bar", tag: "div", part: "progress" },
        ],
      },
    ],
  }),
  define({
    component: "checkbox",
    mount: checkbox,
    variants: [
      {
        // The convenience shape: the component renders the label row, and the
        // box is its child. Both names are the reference's.
        options: { label: "Agree" },
        slots: [
          { slot: "label", tag: "label" },
          { slot: "checkbox", tag: "span" },
          { slot: "checkbox-input", tag: "input" },
          { slot: "checkbox-indicator", tag: "span", part: "indicator" },
        ],
      },
      {
        // The reference shape: the box is the root, the host writes the label.
        options: {},
        slots: [
          { slot: "checkbox", tag: "span" },
          { slot: "checkbox-input", tag: "input" },
          { slot: "checkbox-indicator", tag: "span", part: "indicator" },
        ],
      },
    ],
  }),
  define({
    component: "checkbox-group",
    mount: checkboxGroup,
    variants: [
      {
        options: { label: "Choices", items: [{ id: "one", label: "One" }] },
        slots: [
          { slot: "checkbox-group", tag: "div", hook: ["role", "group"] },
          { slot: "checkbox", tag: "span", hook: ["role", "checkbox"] },
          { slot: "checkbox-indicator", tag: "span" },
        ],
      },
    ],
  }),
  define({
    component: "collapsible",
    mount: collapsible,
    variants: [
      {
        options: { label: "Details", defaultOpen: true, children: ["Body"] },
        slots: [
          { slot: "collapsible", tag: "div" },
          { slot: "collapsible-trigger", tag: "button" },
          { slot: "collapsible-panel", tag: "div", hook: ["role", "region"] },
        ],
      },
    ],
  }),
  define({
    component: "color-picker",
    mount: colorPicker,
    variants: [
      {
        options: { label: "Color", presets: ["#ff0000"] },
        open,
        slots: [
          { slot: "color-picker", tag: "div" },
          // The trigger and the formatted value share the reference's row slot;
          // the trigger itself holds only the swatch.
          { slot: "row", tag: "div" },
          { slot: "popover-trigger", tag: "button" },
          { slot: "color-picker-value", tag: "span" },
          { slot: "popover-content", tag: "div", hook: ["role", "dialog"] },
          { slot: "color-picker-area", tag: "div", hook: ["role", "slider"] },
          { slot: "color-picker-slider", tag: "div" },
          { slot: "color-picker-input", tag: "input" },
          { slot: "color-picker-swatch", tag: "span" },
          { slot: "color-picker-swatches", tag: "div" },
          { slot: "color-picker-swatch-item", tag: "button" },
        ],
      },
    ],
  }),
  define({
    component: "combobox",
    mount: combobox,
    variants: [
      {
        options: {
          label: "Fruit",
          options: [
            { value: "apple", label: "Apple" },
            { value: "pear", label: "Pear" },
          ],
          defaultOpen: true,
        },
        slots: [
          { slot: "combobox", tag: "div" },
          { slot: "combobox-input", tag: "input", hook: ["role", "combobox"] },
          { slot: "combobox-content", tag: "div" },
          { slot: "combobox-list", tag: "div", hook: ["role", "listbox"] },
          { slot: "combobox-item", tag: "div", count: 2 },
          { slot: "combobox-item-text", tag: "span", count: 2 },
        ],
      },
    ],
  }),
  define({
    component: "command",
    mount: command,
    variants: [
      {
        options: {
          defaultOpen: true,
          label: "Commands",
          groups: [
            {
              id: "file",
              label: "File",
              items: [{ id: "save", label: "Save", shortcut: "Cmd+S" }],
            },
          ],
        },
        slots: [
          { slot: "command", tag: "div", part: "panel", hook: ["role", "dialog"] },
          { slot: "command-input", tag: "input", part: "input" },
          { slot: "command-list", tag: "div", part: "list" },
          { slot: "command-group", tag: "div" },
          { slot: "command-group-label", tag: "div", part: "group-label" },
          { slot: "command-item", tag: "div", part: "option" },
          { slot: "command-status", tag: "div", part: "status" },
          { slot: "command-item-text", tag: "span", part: "option-label" },
          { slot: "command-shortcut", tag: "span", part: "option-shortcut" },
        ],
      },
    ],
  }),
  define({
    component: "date-input",
    mount: dateInput,
    variants: [
      {
        options: { label: "Date" },
        slots: [{ slot: "date-input", tag: "div" }],
      },
    ],
  }),
  define({
    component: "date-picker",
    mount: datePicker,
    variants: [
      {
        options: { defaultOpen: true, label: "Date" },
        slots: [
          { slot: "date-picker", tag: "div" },
          { slot: "date-picker-input", tag: "input" },
          { slot: "date-picker-trigger", tag: "button" },
          { slot: "date-picker-content", tag: "div", hook: ["role", "dialog"] },
          // The panel's month controls and grid are the calendar's parts.
          { slot: "calendar-previous", tag: "button" },
          { slot: "calendar-next", tag: "button" },
          { slot: "calendar-grid", tag: "div", hook: ["role", "grid"] },
          { slot: "calendar-weekdays", tag: "div" },
          { slot: "calendar-weekday", tag: "div", count: 7 },
          { slot: "calendar-week", tag: "div" },
          { slot: "calendar-day", tag: "div", hook: ["role", "gridcell"] },
        ],
      },
    ],
  }),
  define({
    component: "dialog",
    mount: dialog,
    variants: [
      {
        options: { open: true, description: "Details" },
        slots: [
          { slot: "dialog-content", tag: "div", hook: ["role", "dialog"] },
          { slot: "dialog-backdrop", tag: "div" },
          { slot: "dialog-description", tag: "p", part: "description" },
        ],
      },
    ],
  }),
  define({
    component: "drawer",
    mount: drawer,
    variants: [
      {
        options: { open: true, description: "More" },
        slots: [
          { slot: "drawer-content", tag: "div", hook: ["role", "dialog"] },
          { slot: "drawer-backdrop", tag: "div" },
          { slot: "drawer-description", tag: "p", part: "description" },
          { slot: "drawer-title", tag: "h2", part: "title" },
          { slot: "drawer-close", tag: "button", part: "close" },
          { slot: "drawer-handle", tag: "button", part: "handle" },
        ],
      },
    ],
  }),
  define({
    component: "field",
    mount: field,
    variants: [
      {
        options: { label: "Name", hint: "Your name", error: "Required" },
        slots: [
          { slot: "field", tag: "div" },
          { slot: "field-label", tag: "label" },
          { slot: "field-description", tag: "div" },
          { slot: "field-error", tag: "div" },
        ],
      },
    ],
  }),
  define({
    component: "file-input",
    mount: fileInput,
    variants: [
      {
        options: { label: "Files", dropzone: true },
        slots: [
          { slot: "file-input", tag: "div", hook: ["role", "group"] },
          { slot: "file-input-input", tag: "input", hook: ["type", "file"] },
          { slot: "file-input-trigger", tag: "button" },
          { slot: "file-input-dropzone", tag: "div" },
        ],
      },
    ],
  }),
  define({
    component: "hover-card",
    mount: hoverCard,
    variants: [
      {
        options: { defaultOpen: true, label: "Preview", children: ["Body"] },
        slots: [{ slot: "hover-card-content", tag: "div", hook: ["role", "dialog"] }],
      },
    ],
  }),
  define({
    component: "image-cropper",
    mount: imageCropper,
    variants: [
      {
        options: { src: "/photo.png" },
        slots: [
          { slot: "image-cropper", tag: "div" },
          { slot: "image-cropper-viewport", tag: "div" },
          { slot: "image-cropper-image", tag: "img" },
          { slot: "image-cropper-selection", tag: "div", hook: ["role", "slider"] },
          { slot: "image-cropper-grid", tag: "span", part: "grid" },
          { slot: "image-cropper-handle", tag: "span", part: "handle", count: 8 },
          { slot: "image-cropper-result", tag: "div", part: "preview" },
          { slot: "image-cropper-zoom", tag: "input", hook: ["type", "range"] },
        ],
      },
    ],
  }),
  define({
    component: "input",
    mount: input,
    variants: [
      {
        options: { label: "Name" },
        slots: [
          { slot: "input", tag: "input" },
          { slot: "input-group", tag: "div", part: "input-wrapper" },
        ],
      },
      {
        options: { label: "Name", value: "Ada", clearable: true },
        slots: [
          { slot: "input", tag: "input" },
          { slot: "input-group", tag: "div" },
          { slot: "input-clear", tag: "button" },
        ],
      },
    ],
  }),
  define({
    component: "label",
    mount: label,
    variants: [
      {
        options: { label: "Name" },
        slots: [{ slot: "label", tag: "label" }],
      },
    ],
  }),
  define({
    component: "listbox",
    mount: listbox,
    variants: [
      {
        options: {
          options: [
            { value: "one", label: "One" },
            { value: "two", label: "Two" },
          ],
        },
        slots: [
          { slot: "listbox", tag: "div", hook: ["role", "listbox"] },
          { slot: "listbox-item", tag: "div", hook: ["role", "option"], count: 2 },
        ],
      },
    ],
  }),
  define({
    component: "menubar",
    mount: menubar,
    variants: [
      {
        options: { items: [{ value: "file", label: "File" }] },
        slots: [
          { slot: "menubar", tag: "div", hook: ["role", "menubar"] },
          { slot: "menu-trigger", tag: "button", hook: ["role", "menuitem"] },
        ],
      },
    ],
  }),
  define({
    component: "menu",
    mount: menu,
    variants: [
      {
        options: {
          defaultOpen: true,
          label: "Actions",
          items: [
            { id: "open", label: "Open", shortcut: "Cmd+O" },
            { id: "line", kind: "separator", label: "Divider" },
            {
              id: "group",
              kind: "group",
              label: "More",
              children: [{ id: "flag", kind: "checkbox", label: "Flag" }],
            },
          ],
        },
        slots: [
          { slot: "menu-content", tag: "div", hook: ["role", "menu"] },
          { slot: "menu-item", tag: "div", hook: ["role", "menuitem"] },
          { slot: "menu-shortcut", tag: "span" },
          { slot: "menu-separator", tag: "div", hook: ["role", "separator"] },
          { slot: "menu-group", tag: "div", hook: ["role", "group"] },
          { slot: "menu-group-label", tag: "span" },
          { slot: "menu-checkbox-item", tag: "div", hook: ["role", "menuitemcheckbox"] },
          { slot: "menu-item-indicator", tag: "span", part: "indicator" },
        ],
      },
    ],
  }),
  define({
    component: "meter",
    mount: meter,
    variants: [
      {
        options: {},
        slots: [
          { slot: "meter", tag: "div", hook: ["role", "meter"] },
          { slot: "meter-track", tag: "span", part: "track" },
          { slot: "meter-indicator", tag: "span", part: "bar" },
        ],
      },
    ],
  }),
  define({
    component: "navigation-menu",
    mount: navigationMenu,
    variants: [
      {
        options: {
          label: "Main",
          items: [{ id: "products", label: "Products", content: ["Body"] }],
        },
        slots: [
          { slot: "navigation-menu", tag: "nav" },
          { slot: "navigation-menu-list", tag: "ul", hook: ["role", "menubar"] },
          { slot: "navigation-menu-item", tag: "li", part: "item", hook: ["role", "none"] },
          { slot: "navigation-menu-trigger", tag: "button", hook: ["role", "menuitem"] },
          { slot: "navigation-menu-content", tag: "div", hook: ["role", "region"] },
          // The bar's own chrome: the arrow under the open trigger and the box
          // the open panel renders inside. Both exist while closed, so the map
          // sees them without opening a panel.
          { slot: "navigation-menu-indicator", tag: "div", part: "indicator", hook: ["aria-hidden", "true"] },
          { slot: "navigation-menu-viewport", tag: "div", part: "viewport" },
        ],
      },
    ],
  }),
  define({
    component: "number-input",
    mount: numberInput,
    variants: [
      {
        options: { label: "Count" },
        slots: [
          { slot: "number-input", tag: "div" },
          { slot: "number-input-group", tag: "div" },
          { slot: "number-input-control", tag: "input", hook: ["role", "spinbutton"] },
          { slot: "number-input-decrement", tag: "button" },
          { slot: "number-input-increment", tag: "button" },
        ],
      },
    ],
  }),
  define({
    component: "otp-input",
    mount: otpInput,
    variants: [
      {
        options: { label: "Code", length: 4 },
        slots: [
          { slot: "otp-input", tag: "div", hook: ["role", "group"] },
          { slot: "otp-input-slot", tag: "input", count: 4 },
        ],
      },
    ],
  }),
  define({
    component: "pagination",
    mount: pagination,
    variants: [
      {
        options: { pageCount: 10, defaultPage: 5 },
        slots: [
          { slot: "pagination", tag: "nav" },
          { slot: "pagination-list", tag: "ul" },
          { slot: "pagination-item", tag: "li" },
          { slot: "pagination-link", tag: "button" },
          { slot: "pagination-previous", tag: "button" },
          { slot: "pagination-next", tag: "button" },
          { slot: "pagination-ellipsis", tag: "li" },
          { slot: "pagination-first", tag: "button" },
          { slot: "pagination-last", tag: "button" },
        ],
      },
    ],
  }),
  define({
    component: "password-input",
    mount: passwordInput,
    variants: [
      {
        options: { label: "Password" },
        slots: [
          { slot: "password-input", tag: "div" },
          { slot: "password-input-control", tag: "input" },
          { slot: "password-input-toggle", tag: "button" },
          { slot: "caps-lock", tag: "p", part: "caps-lock", hook: ["role", "status"] },
          { slot: "strength", tag: "div", part: "strength" },
        ],
      },
    ],
  }),
  define({
    component: "popover",
    mount: popover,
    variants: [
      {
        options: { defaultOpen: true, label: "Popover", children: ["Body"] },
        slots: [{ slot: "popover-content", tag: "div" }],
      },
    ],
  }),
  define({
    component: "progress",
    mount: progress,
    variants: [
      {
        options: { value: 50, showValue: true },
        slots: [
          { slot: "progress", tag: "div", hook: ["role", "progressbar"] },
          { slot: "progress-track", tag: "span", part: "track" },
          { slot: "progress-indicator", tag: "span", part: "bar" },
          { slot: "progress-value", tag: "span", part: "value" },
        ],
      },
    ],
  }),
  define({
    component: "radio",
    mount: radio,
    variants: [
      {
        options: {
          label: "Choice",
          indicator: ["dot"],
          items: [{ value: "one", label: "One" }],
        },
        slots: [
          { slot: "radio-group", tag: "div", hook: ["role", "radiogroup"] },
          // The row is the reference's label slot; the radio is the dot inside
          // it, which is what its stylesheet sizes.
          { slot: "label", tag: "label" },
          { slot: "radio", tag: "span", hook: ["role", "radio"] },
          { slot: "radio-indicator", tag: "span" },
        ],
      },
    ],
  }),
  define({
    component: "rating",
    mount: rating,
    variants: [
      {
        options: { label: "Rating", max: 5 },
        slots: [
          { slot: "rating", tag: "div", part: "rating", hook: ["role", "slider"] },
          { slot: "rating-item", tag: "button", part: "star", count: 5 },
        ],
      },
    ],
  }),
  define({
    component: "resizable",
    mount: resizable,
    variants: [
      {
        options: {
          panels: [
            { id: "one", defaultSize: 50 },
            { id: "two", defaultSize: 50 },
          ],
          children: ["A", "B"],
        },
        slots: [
          { slot: "resizable", tag: "div", hook: ["role", "group"] },
          { slot: "resizable-panel", tag: "div", count: 2 },
          { slot: "resizable-handle", tag: "div", hook: ["role", "separator"] },
        ],
      },
    ],
  }),
  define({
    component: "scroll-area",
    mount: scrollArea,
    variants: [
      {
        options: { label: "Scroller", children: ["Body"] },
        slots: [
          { slot: "scroll-area", tag: "div", hook: ["role", "region"] },
          { slot: "scroll-area-viewport", tag: "div" },
          { slot: "scroll-area-content", tag: "div" },
          { slot: "scroll-area-scrollbar", tag: "div", count: 2 },
          { slot: "scroll-area-thumb", tag: "div", count: 2 },
        ],
      },
    ],
  }),
  define({
    component: "segmented-control",
    mount: segmentedControl,
    variants: [
      {
        options: { label: "View", items: [{ value: "day", label: "Day" }] },
        slots: [
          { slot: "segmented-control", tag: "div", hook: ["role", "group"] },
          {
            slot: "segmented-control-item",
            tag: "button",
            hook: ["role", "radio"],
          },
        ],
      },
    ],
  }),
  define({
    component: "select",
    mount: select,
    variants: [
      {
        options: {
          label: "Fruit",
          options: [
            { value: "apple", label: "Apple" },
            { value: "pear", label: "Pear" },
          ],
          defaultValue: "apple",
          clearable: true,
          defaultOpen: true,
        },
        slots: [
          { slot: "select", tag: "div" },
          { slot: "select-trigger", tag: "button", part: "button" },
          { slot: "select-value", tag: "span" },
          { slot: "select-clear", tag: "button" },
          { slot: "select-content", tag: "div" },
          { slot: "select-list", tag: "div", part: "listbox" },
          { slot: "select-item", tag: "div", part: "option", count: 2 },
          { slot: "select-item-text", tag: "span", count: 2 },
        ],
      },
    ],
  }),
  define({
    component: "separator",
    mount: separator,
    variants: [
      {
        options: {},
        slots: [{ slot: "separator", tag: "div", hook: ["role", "separator"] }],
      },
    ],
  }),
  define({
    component: "slider",
    mount: slider,
    variants: [
      {
        options: { label: "Volume", defaultValue: 50 },
        slots: [
          { slot: "slider", tag: "div", hook: ["role", "slider"] },
          { slot: "slider-track", tag: "span", part: "track" },
          { slot: "slider-indicator", tag: "span", part: "fill" },
          { slot: "slider-thumb", tag: "span", part: "thumb" },
        ],
      },
    ],
  }),
  define({
    component: "switch",
    mount: switchControl,
    variants: [
      {
        // The convenience shape: a label row around a bare track.
        options: { label: "Wifi", name: "wifi" },
        slots: [
          { slot: "label", tag: "label" },
          { slot: "switch", tag: "button", hook: ["role", "switch"] },
          { slot: "switch-thumb", tag: "span", part: "thumb" },
          { slot: "switch-input", tag: "input", hook: ["type", "checkbox"] },
        ],
      },
      {
        // The reference shape: the control is the root, the host owns the label.
        options: { name: "wifi" },
        slots: [
          { slot: "switch", tag: "button", hook: ["role", "switch"] },
          { slot: "switch-thumb", tag: "span", part: "thumb" },
          { slot: "switch-input", tag: "input", hook: ["type", "checkbox"] },
        ],
      },
    ],
  }),
  define({
    component: "tabs",
    mount: tabs,
    variants: [
      {
        options: {
          label: "Sections",
          defaultValue: "one",
          items: [{ value: "one", label: "One", content: ["Body"] }],
        },
        slots: [
          { slot: "tabs", tag: "div" },
          { slot: "tabs-list", tag: "div", part: "list", hook: ["role", "tablist"] },
          { slot: "tabs-tab", tag: "button", part: "tab", hook: ["role", "tab"] },
          { slot: "tabs-panel", tag: "div", part: "panel", hook: ["role", "tabpanel"] },
        ],
      },
    ],
  }),
  define({
    component: "textarea",
    mount: textarea,
    variants: [
      {
        options: { label: "Notes" },
        slots: [{ slot: "textarea", tag: "textarea" }],
      },
    ],
  }),
  define({
    component: "time-input",
    mount: timeInput,
    variants: [
      {
        options: { label: "Time" },
        slots: [
          { slot: "time-input", tag: "div", hook: ["role", "group"] },
          { slot: "time-input-segment", tag: "input", count: 2 },
        ],
      },
    ],
  }),
  define({
    component: "timeline",
    mount: timeline,
    variants: [
      {
        options: {
          label: "History",
          items: [
            { id: "made", title: "Made", description: "Created", time: "10:00" },
          ],
        },
        slots: [
          { slot: "timeline", tag: "ol", part: "timeline" },
          { slot: "timeline-item", tag: "li", part: "item" },
          { slot: "timeline-marker", tag: "span", part: "icon" },
          { slot: "timeline-connector", tag: "span", part: "connector" },
          { slot: "timeline-title", tag: "span", part: "title" },
          { slot: "timeline-description", tag: "span", part: "description" },
          { slot: "timeline-time", tag: "time", part: "time" },
        ],
      },
    ],
  }),
  define({
    component: "toast",
    mount: toast,
    variants: [
      {
        options: {
          label: "Notifications",
          messages: [{ id: "one", title: "Saved", description: "All good" }],
        },
        slots: [
          { slot: "toast-region", tag: "div", hook: ["role", "region"] },
          { slot: "toast", tag: "div", hook: ["role", "status"] },
          { slot: "toast-title", tag: "div", part: "title" },
          { slot: "toast-description", tag: "p", part: "description" },
          { slot: "toast-close", tag: "button", part: "close" },
        ],
      },
    ],
  }),
  define({
    component: "toggle",
    mount: toggle,
    variants: [
      {
        options: { label: "Bold", icon: ["B"] },
        slots: [
          { slot: "toggle", tag: "button" },
          { slot: "toggle-icon", tag: "span" },
        ],
      },
    ],
  }),
  define({
    component: "toggle-group",
    mount: toggleGroup,
    variants: [
      {
        options: { label: "Align", items: [{ value: "left", label: "Left", icon: ["L"] }] },
        slots: [
          { slot: "toggle-group", tag: "div", hook: ["role", "group"] },
          { slot: "toggle", tag: "button" },
          { slot: "toggle-icon", tag: "span" },
        ],
      },
    ],
  }),
  define({
    component: "token-input",
    mount: tokenInput,
    variants: [
      {
        options: {
          label: "Recipients",
          tokens: [{ id: "one", label: "Ada" }],
          suggestions: ["alan"],
          inputValue: "al",
        },
        slots: [
          { slot: "token-input", tag: "div", hook: ["role", "group"] },
          { slot: "token-input-host", tag: "div" },
          { slot: "token-input-editor", tag: "input" },
          { slot: "token-input-token", tag: "span" },
          { slot: "token-input-token-remove", tag: "button" },
        ],
      },
    ],
  }),
  define({
    component: "toolbar",
    mount: toolbar,
    variants: [
      {
        options: { label: "Tools", items: [{ value: "bold", label: "Bold" }] },
        slots: [
          { slot: "toolbar", tag: "div", hook: ["role", "toolbar"] },
          { slot: "toolbar-button", tag: "button" },
        ],
      },
    ],
  }),
  define({
    component: "tooltip",
    mount: tooltip,
    variants: [
      {
        options: { defaultOpen: true, label: "Hint" },
        slots: [{ slot: "tooltip-content", tag: "div", hook: ["role", "tooltip"] }],
      },
    ],
  }),
  define({
    component: "tree",
    mount: tree,
    variants: [
      {
        options: {
          label: "Files",
          items: [{ id: "src", label: "src" }],
        },
        slots: [
          { slot: "tree", tag: "ul", hook: ["role", "tree"] },
          { slot: "tree-item", tag: "li", hook: ["role", "treeitem"] },
          { slot: "tree-label", tag: "span" },
        ],
      },
    ],
  }),
  define({
    component: "waterfall-chart",
    mount: waterfallChart,
    variants: [
      {
        options: {
          label: "Trace",
          spans: [
            { id: "root", label: "GET /checkout", startMs: 0, durationMs: 120, depth: 0, children: ["db"] },
            { id: "db", label: "SELECT", startMs: 10, durationMs: 40, depth: 1, status: "ok" },
          ],
        },
        slots: [
          { slot: "waterfall", tag: "div" },
          { slot: "waterfall-header-row", tag: "div" },
          { slot: "waterfall-column-header", tag: "div", count: 2 },
          { slot: "waterfall-axis", tag: "div" },
          { slot: "waterfall-tick", tag: "span", count: 5 },
          { slot: "waterfall-row", tag: "div" },
          { slot: "waterfall-row-header", tag: "div" },
          { slot: "waterfall-indicator", tag: "button" },
          { slot: "waterfall-cell", tag: "span" },
          { slot: "waterfall-bar", tag: "span" },
        ],
      },
    ],
  }),
  define({
    component: "waterfall",
    mount: waterfall,
    variants: [
      {
        options: {},
        slots: [{ slot: "waterfall", tag: "div", part: "container" }],
      },
    ],
  }),
];

describe("data-slot: the reference's names on our elements", () => {
  for (const entry of cases) {
    it(entry.component, () => {
      entry.run();
    });
  }
});