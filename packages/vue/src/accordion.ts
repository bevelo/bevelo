// The Vue adapter for `Accordion`: the primitive owns the
// open machine and the roving tab stop; Vue owns the elements and the focus
// movement the primitive cannot perform. The host's keydown chains after the
// primitive's, so a prevented default means the tab stop already moved, and the
// wrapper focuses the matching trigger — the same contract the React adapter
// documents.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { accordionPrimitive } from "@bevelo/core";
import type { PrimitiveAccordionItem as AccordionItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";
import { vueOptions } from "./options";

/** The imperative half of an `Accordion`. Each call is a press on the named triggers, so it reports through `onChange`. */
export interface AccordionApi {
  open(value: string): void;
  close(value: string): void;
  openAll(): void;
  closeAll(): void;
}

const schema = vueOptions(accordionPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

export const Accordion = defineComponent({
  name: "Accordion",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: [String, Array], required: false },
    defaultValue: { type: [String, Array], required: false },
    type: { type: String, default: "single" },
    collapsible: { type: Boolean, default: true },
    disabled: { type: Boolean, default: false },
    headingLevel: { type: Number, default: 3 },
    keepMounted: { type: Boolean, default: false },
    items: { type: Array, default: () => [] },
    id: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(accordionPrimitive, schema.bind(props));
    const raw = handle.api as unknown as { isOpen(value: string): boolean; toggle(value: string): void };
    const values = (): string[] => (props.items as readonly AccordionItem[]).map((item) => item.value);
    const api: AccordionApi = {
      open: (value) => {
        if (!raw.isOpen(value)) raw.toggle(value);
      },
      close: (value) => {
        if (raw.isOpen(value)) raw.toggle(value);
      },
      openAll: () => {
        for (const value of values()) api.open(value);
      },
      closeAll: () => {
        for (const value of values()) api.close(value);
      },
    };
    expose({ api });

    return () => {
      const rows = (props.items as readonly AccordionItem[]).map((item, index) => {
        const address = { index };
        const trigger = renderPart(
          handle,
          "trigger",
          { key: "trigger" },
          item.label,
          address,
        );
        const header = renderPart(handle, "header", { key: "header" }, [trigger], address);
        const content = item.content === undefined ? undefined : descriptionNodes(item.content);
        const panel = renderPart(handle, "panel", { key: "panel" }, content, address);
        return renderPart(
          handle,
          "item",
          { key: item.value },
          [header, panel],
          address,
        );
      });
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle, "root", host, rows);
    };
  },
});

/** Props for `Accordion`. */
export type AccordionProps = InstanceType<typeof Accordion>["$props"];
