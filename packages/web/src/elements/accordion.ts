// <bevelo-accordion> — strict custom element: items arrive as a property (an
// array has no string form), the focus movement is the chained keydown the
// adapters document — the primitive moves the tab stop, the element focuses
// the matching trigger.
//
// Light-DOM children with `slot="trigger-<value>"` replace that item's label
// and children with `slot="panel-<value>"` fill its panel, so a host places
// any markup in a row without building description trees.
//
// @stable — follows semver.

import { accordionPrimitive } from "@bevelo/core/primitives/accordion";
import { defineStrictElement } from "../strict/element";
import { withMethods } from "../strict/extend-api";
import type { WithApi } from "../strict/extend-api";
import type { PrimitiveAccordionApi } from "@bevelo/core";
import type { StrictTreeChild } from "../strict/element";

const AccordionElement = defineStrictElement(accordionPrimitive, {
  tag: "bevelo-accordion",
  bindings: {
    value: "list",
    type: "text",
    collapsible: "boolean",
    disabled: "boolean",
    headingLevel: "number",
    keepMounted: "boolean",
    id: "text",
  },
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, slotted, options }) => {
    const items = (options.items ?? []) as readonly { value: string; label: string; content?: readonly StrictTreeChild[] }[];
    const rows = items.map((item, index) => {
      const address = { index };
      const label = slotted("trigger-" + item.value);
      const content = slotted("panel-" + item.value);
      const trigger = part("trigger", label.length > 0 ? label : [item.label], {}, address);
      const header = part("header", [trigger], {}, address);
      const panel = part(
        "panel",
        content.length > 0 ? content : item.content === undefined ? [] : [...item.content],
        {},
        address,
      );
      return part("item", [header, panel], { key: item.value }, address);
    });
    return [part("root", rows)];
  },
  extendApi: (api: PrimitiveAccordionApi, host) => withMethods(api, accordionMethods(api, host)),
});

function accordionMethods(api: PrimitiveAccordionApi, host: HTMLElement) {
  const values = (): readonly string[] =>
    (((host as { items?: unknown }).items ?? []) as readonly { value: string }[]).map((item) => item.value);
  const open = (value: string): void => {
    if (!api.isOpen(value)) api.toggle(value);
  };
  const close = (value: string): void => {
    if (api.isOpen(value)) api.toggle(value);
  };
  return {
    open,
    close,
    openAll: (): void => {
      for (const value of values()) open(value);
    },
    closeAll: (): void => {
      for (const value of values()) close(value);
    },
  };
}

/** The element's `api`: the primitive's methods plus the controller the other adapters offer. */
export const UiAccordionElement = AccordionElement as WithApi<
  typeof AccordionElement,
  ReturnType<typeof accordionMethods>
>;

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-accordion": InstanceType<typeof UiAccordionElement>;
  }
}
