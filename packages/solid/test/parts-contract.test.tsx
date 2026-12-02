// The runtime contract between a hand-written composition surface and the primitive
// it projects, on Solid.
//
// The React half (packages/react/test/parts-contract.test.tsx) states the question; this
// file asks it of the Solid surfaces. A host that places `<CardTitle>` must get the
// element the primitive describes: the same tag, and the string attributes the
// primitive's own part carries.
//
// Each surface is mounted with its root and every part it exports, using the props the
// component needs to have parts at all (the PROPS map mirrors the React half). The
// assertions are read off the primitive: a `<name>Primitive` instance is created with the
// same options, and every element with a `data-part` in the rendered tree must match
// `instance.part(name)`'s tag and every string attribute it declares.
//
// Not asserted: `class`, `style` and `hidden` (the stylesheet's and the adapter's, not a
// part's contract), and event attributes. A part the primitive omits for the chosen
// options renders nothing, so there is nothing to find. A `data-part` the primitive does
// not describe fails: that is an element no host can place.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { createComponent, type JSX } from "solid-js";
import { render } from "solid-js/web";
import * as core from "@bevelo/core";

import * as accordionParts from "../src/accordion-parts";
import * as alertParts from "../src/alert-parts";
import * as alertDialogParts from "../src/alert-dialog-parts";
import * as aspectRatioParts from "../src/aspect-ratio-parts";
import * as breadcrumbParts from "../src/breadcrumb-parts";
import * as cardParts from "../src/card-parts";
import * as carouselParts from "../src/carousel-parts";
import * as collapsibleParts from "../src/collapsible-parts";
import * as comboboxParts from "../src/combobox-parts";
import * as dialogParts from "../src/dialog-parts";
import * as directionParts from "../src/direction-parts";
import * as drawerParts from "../src/drawer-parts";
import * as emptyStateParts from "../src/empty-state-parts";
import * as errorStateParts from "../src/error-state-parts";
import * as imageParts from "../src/image-parts";
import * as imageCropperParts from "../src/image-cropper-parts";
import * as itemParts from "../src/item-parts";
import * as listboxParts from "../src/listbox-parts";
import * as resizableParts from "../src/resizable-parts";
import * as scrollAreaParts from "../src/scroll-area-parts";
import * as selectParts from "../src/select-parts";
import * as sheetParts from "../src/sheet-parts";
import * as sidebarParts from "../src/sidebar-parts";
import * as spinnerParts from "../src/spinner-parts";
import * as stepsParts from "../src/steps-parts";
import * as tableParts from "../src/table-parts";
import * as timelineParts from "../src/timeline-parts";
import * as toastParts from "../src/toast-parts";
import * as toggleParts from "../src/toggle-parts";
import * as treeParts from "../src/tree-parts";
import * as treeGridParts from "../src/tree-grid-parts";
import * as virtualListParts from "../src/virtual-list-parts";
import * as waterfallParts from "../src/waterfall-parts";
import * as waterfallChartParts from "../src/waterfall-chart-parts";

/** The part-snapshot the kernel exposes for one slot. */
interface PartSnapshot {
  readonly tag: string;
  readonly attrs: Record<string, unknown>;
}

/** The slice of a primitive instance this test reads. */
interface PrimitiveInstance {
  part(name: string, address?: number): PartSnapshot | undefined;
}

type PrimitiveFactory = ((options?: Record<string, unknown>) => PrimitiveInstance) & {
  readonly name: string;
  readonly optionNames: readonly string[];
};

/**
 * The hand-written surfaces, and the primitive each one projects. Both halves are explicit:
 * the module is what a host imports, the primitive name is what the file imports. A surface
 * added without an entry here has no contract test, which is the failure this list makes
 * visible.
 */
const SURFACES: Record<string, { module: Record<string, unknown>; primitive: string }> = {
  accordion: { module: accordionParts, primitive: "accordionPrimitive" },
  alert: { module: alertParts, primitive: "alertPrimitive" },
  "alert-dialog": { module: alertDialogParts, primitive: "alertDialogPrimitive" },
  "aspect-ratio": { module: aspectRatioParts, primitive: "aspectRatioPrimitive" },
  breadcrumb: { module: breadcrumbParts, primitive: "breadcrumbPrimitive" },
  card: { module: cardParts, primitive: "cardPrimitive" },
  carousel: { module: carouselParts, primitive: "carouselPrimitive" },
  collapsible: { module: collapsibleParts, primitive: "collapsiblePrimitive" },
  combobox: { module: comboboxParts, primitive: "comboboxPrimitive" },
  dialog: { module: dialogParts, primitive: "dialogPrimitive" },
  direction: { module: directionParts, primitive: "directionPrimitive" },
  drawer: { module: drawerParts, primitive: "drawerPrimitive" },
  "empty-state": { module: emptyStateParts, primitive: "emptyStatePrimitive" },
  "error-state": { module: errorStateParts, primitive: "errorStatePrimitive" },
  image: { module: imageParts, primitive: "imagePrimitive" },
  "image-cropper": { module: imageCropperParts, primitive: "imageCropperPrimitive" },
  item: { module: itemParts, primitive: "itemPrimitive" },
  listbox: { module: listboxParts, primitive: "listboxPrimitive" },
  resizable: { module: resizableParts, primitive: "resizablePrimitive" },
  "scroll-area": { module: scrollAreaParts, primitive: "scrollAreaPrimitive" },
  select: { module: selectParts, primitive: "selectPrimitive" },
  sheet: { module: sheetParts, primitive: "sheetPrimitive" },
  sidebar: { module: sidebarParts, primitive: "sidebarPrimitive" },
  spinner: { module: spinnerParts, primitive: "spinnerPrimitive" },
  steps: { module: stepsParts, primitive: "stepsPrimitive" },
  table: { module: tableParts, primitive: "tablePrimitive" },
  timeline: { module: timelineParts, primitive: "timelinePrimitive" },
  toast: { module: toastParts, primitive: "toastPrimitive" },
  toggle: { module: toggleParts, primitive: "togglePrimitive" },
  tree: { module: treeParts, primitive: "treePrimitive" },
  "tree-grid": { module: treeGridParts, primitive: "treeGridPrimitive" },
  "virtual-list": { module: virtualListParts, primitive: "virtualListPrimitive" },
  waterfall: { module: waterfallParts, primitive: "waterfallPrimitive" },
  "waterfall-chart": { module: waterfallChartParts, primitive: "waterfallChartPrimitive" },
};

/**
 * The props each surface needs for its parts to exist. Same as the React half: an option
 * without which the primitive omits a part entirely (a toast with no message has no item).
 */
const PROPS: Record<string, Record<string, unknown>> = {
  accordion: { items: [{ id: "a", label: "A" }] },
  alert: { title: "Saved", description: "All good" },
  "alert-dialog": { description: "Delete it?" },
  breadcrumb: { items: [{ id: "a", label: "A" }] },
  carousel: { label: "Slides" },
  collapsible: { label: "More" },
  combobox: {
    label: "Pick",
    options: [{ value: "a", label: "A", icon: "★" }],
    value: "a",
    trigger: true,
    status: "idle",
    create: "New",
  },
  dialog: { description: "Details" },
  drawer: { label: "Drawer" },
  "image-cropper": { alt: "A picture", src: "" },
  image: { alt: "A picture", src: "" },
  item: { title: "Row" },
  listbox: {
    label: "Options",
    options: [{ value: "a", label: "A", icon: "★" }],
    value: "a",
    indicator: true,
  },
  resizable: { panels: [{ id: "a" }, { id: "b" }] },
  select: { label: "Pick", options: [{ value: "a", label: "A" }] },
  sidebar: { label: "Nav" },
  steps: { items: [{ id: "a", label: "A" }], current: "a" },
  timeline: { items: [{ id: "a", title: "A" }] },
  toast: {
    messages: [
      {
        id: "t1",
        title: "Saved",
        description: "All good",
        duration: 5000,
        action: { label: "Undo" },
        progress: 0.4,
      },
    ],
  },
  toggle: { label: "Bold" },
  tree: { label: "Tree", items: [{ id: "a", label: "A" }] },
  "virtual-list": { count: 5, itemSize: 24 },
};

const SKIPPED = new Set(["class", "style", "hidden"]);
const EVENT_ATTRIBUTE = /^on[A-Z]/u;

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

function mount(node: () => JSX.Element): void {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
}

/**
 * The primitive's part for a rendered `data-part`.
 *
 * A slot is normally named after the marker it writes, so the name is the lookup. The
 * exception is a part the component puts on its own root (`CarouselRegion`,
 * `ResizableSurfacePart`): the surface projects it as `parts.Root`, so the root slot answers,
 * provided it writes that marker.
 */
function partFor(instance: PrimitiveInstance, dataPart: string): PartSnapshot | undefined {
  const direct = instance.part(dataPart, 0);
  if (direct !== undefined) return direct;
  const rootPart = instance.part("root", 0);
  return rootPart?.attrs["data-part"] === dataPart ? rootPart : undefined;
}

describe("hand-written solid composition surfaces", () => {
  for (const [name, surface] of Object.entries(SURFACES)) {
    it(name + " renders every part with the primitive's tag and attributes", () => {
      const factory = (core as unknown as Record<string, PrimitiveFactory>)[surface.primitive];
      if (factory === undefined) {
        throw new Error("@bevelo/core exports no " + surface.primitive);
      }
      const props = PROPS[name] ?? {};
      // Pinned ids: the contract is the seed, not the generated id, so the instance in this
      // test and the one the surface creates agree on every id-derived attribute.
      const options: Record<string, unknown> = { ...props };
      if (factory.optionNames.includes("id")) options["id"] = "contract";
      if (factory.optionNames.includes("idSeed")) options["idSeed"] = "contract";
      const instance = factory(options);

      const names = Object.keys(surface.module);
      const rootName = names.find((key) => key.endsWith("RootPart"));
      if (rootName === undefined) {
        throw new Error(name + " exports no *RootPart");
      }
      const Root = surface.module[rootName] as (input: Record<string, unknown>) => JSX.Element;
      const partNames = names.filter(
        (key) =>
          !key.endsWith("RootPart") &&
          !key.endsWith("Props") &&
          // A root published under the component's own part name (`CarouselRegion`,
          // `ResizableSurface`) is the root again; mounting it as a child would make a
          // second instance whose parts are not the ones under test.
          surface.module[key] !== Root &&
          typeof surface.module[key] === "function",
      );

      mount(() =>
        createComponent(Root, {
          ...options,
          get children() {
            return partNames.map((partName) =>
              createComponent(surface.module[partName] as never, { index: 0 }),
            );
          },
        }),
      );

      const checked: string[] = [];
      for (const element of document.body.querySelectorAll<HTMLElement>("[data-part]")) {
        const dataPart = element.getAttribute("data-part");
        if (dataPart === null) continue;
        const part = partFor(instance, dataPart);
        if (part === undefined) {
          throw new Error(
            name +
              ' renders data-part="' +
              dataPart +
              '" but ' +
              surface.primitive +
              " describes no such part for these options",
          );
        }
        expect(element.tagName.toLowerCase(), name + ' part "' + dataPart + '" tag').toBe(part.tag);
        for (const [attribute, value] of Object.entries(part.attrs)) {
          if (typeof value !== "string") continue;
          if (SKIPPED.has(attribute) || EVENT_ATTRIBUTE.test(attribute)) continue;
          expect(
            element.getAttribute(attribute),
            name + ' part "' + dataPart + '" attribute ' + attribute,
          ).toBe(value);
        }
        if (!checked.includes(dataPart)) checked.push(dataPart);
      }

      // A surface that renders no part passes every assertion above by checking nothing.
      expect(checked.length, name + " rendered no data-part element").toBeGreaterThan(0);
    });
  }
});
