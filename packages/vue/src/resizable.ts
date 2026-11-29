// The Vue adapter for `Resizable` on the headless path: the primitive owns the
// percentage list, pair limits, the separator ARIA range and both gestures;
// the dom probes measure and capture; Vue places the panels and separators.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { resizablePrimitive } from "@ui-kit/core/primitives/resizable";
import type { PrimitiveResizableOptions } from "@ui-kit/core/primitives/resizable";
import { resizableGroupExtent, resizablePrepareDrag, resizableReleaseDrag } from "@ui-kit/dom";
import type { ResizablePanel } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";

const EMPTY_PANELS: readonly ResizablePanel[] = [];

export const Resizable = defineComponent({
  name: "Resizable",
  inheritAttrs: false,
  props: {
    direction: { type: String, default: "horizontal" },
    panels: { type: Array, required: false },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    id: { type: String, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(resizablePrimitive, () => ({
      direction: props.direction,
      panels: (props.panels as readonly ResizablePanel[] | undefined) ?? EMPTY_PANELS,
      disabled: props.disabled,
      label: props.label,
      onResize: attrs["onResize"],
      measureGroup: resizableGroupExtent,
      prepareDrag: resizablePrepareDrag,
      releaseDrag: resizableReleaseDrag,
    } as Partial<PrimitiveResizableOptions>));

    return () => {
      void handle.revision.value;
      const panels = (props.panels as readonly ResizablePanel[] | undefined) ?? EMPTY_PANELS;
      const slotNodes = slots.default?.() ?? [];
      const parts: unknown[] = [];
      panels.forEach((panel, index) => {
        if (index > 0) {
          parts.push(
            renderPart(handle as never, "handle", { key: "separator:" + String(index - 1) }, undefined, { index: index - 1 }),
          );
        }
        const content = slotNodes[index];
        parts.push(
          renderPart(
            handle as never,
            "panel",
            { key: "panel:" + panel.id },
            content !== undefined ? [content as never] : undefined,
            { index },
          ),
        );
      });
      const host: Record<string, unknown> = { id: props.id };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onResize") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, parts as never);
    };
  },
});

/** Props for `Resizable`. */
export type ResizableProps = InstanceType<typeof Resizable>["$props"];
