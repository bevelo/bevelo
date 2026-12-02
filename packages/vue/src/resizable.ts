// The Vue adapter for `Resizable`: the primitive owns the
// percentage list, pair limits, the separator ARIA range and both gestures;
// the dom probes measure and capture; Vue places the panels and separators.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import type { VNodeChild } from "vue";
import { resizablePrimitive } from "@bevelo/core/primitives/resizable";
import type { PrimitiveResizableOptions } from "@bevelo/core/primitives/resizable";
import { resizableController } from "@bevelo/core";
import type { ResizableController, ResizablePanel } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(resizablePrimitive);

const EMPTY_PANELS: readonly ResizablePanel[] = [];

export const Resizable = defineComponent({
  name: "Resizable",
  inheritAttrs: false,
  props: {
    ...schema.props,
    direction: { type: String, default: "horizontal" },
    panels: { type: Array, required: false },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    id: { type: String, required: false },
  },
  emits: {
    ...schema.emits,
    /** The layout after a gesture, with `{ reason }`, beside `resize`. */
    layoutChange: (_layout: number[], _details: { readonly reason: string }) => true,
    /** The committed layout, with `{ reason }`, beside `resize`. */
    layoutCommit: (_layout: number[], _details: { readonly reason: string }) => true,
  },
  setup(props, { attrs, slots, emit, expose }) {
    const panelList = (): readonly ResizablePanel[] =>
      (props.panels as readonly ResizablePanel[] | undefined) ?? EMPTY_PANELS;
    // The primitive reports a committed layout once; the layout events are the
    // same report under the names and `{ reason }` payload the other adapters use.
    const reportLayout = (sizes: number[]): void => {
      emit("resize", sizes);
      emit("layoutChange", sizes, { reason: "drag" });
      emit("layoutCommit", sizes, { reason: "drag" });
    };
    const handle = usePrimitive(resizablePrimitive, schema.bind(props, () => ({
      panels: panelList(),
      onResize: reportLayout,
    } as Partial<PrimitiveResizableOptions>)));
    const api: ResizableController = resizableController(
      handle.api as unknown as { sizes(): readonly number[]; adjust(index: number, move: number): void },
      panelList,
    );
    expose({ api });

    return () => {
      void handle.revision.value;
      const panels = (props.panels as readonly ResizablePanel[] | undefined) ?? EMPTY_PANELS;
      const slotNodes = slots.default?.() ?? [];
      const parts: VNodeChild[] = [];
      panels.forEach((panel, index) => {
        if (index > 0) {
          parts.push(
            renderPart(handle, "handle", { key: "separator:" + String(index - 1) }, undefined, { index: index - 1 }),
          );
        }
        const content = slotNodes[index];
        parts.push(
          renderPart(
            handle,
            "panel",
            { key: "panel:" + panel.id },
            content !== undefined ? [content] : undefined,
            { index },
          ),
        );
      });
      const host: Record<string, unknown> = { id: props.id };
      for (const [key, value] of Object.entries(attrs)) {
        host[key] = value;
      }
      return renderPart(handle, "root", host, parts);
    };
  },
});

/** Props for `Resizable`. */
export type ResizableProps = InstanceType<typeof Resizable>["$props"];
