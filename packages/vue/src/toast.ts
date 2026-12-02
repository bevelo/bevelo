// The Vue adapter for `Toast` on the headless path: the primitive owns the
// timer machine and the pause/resume; the entry/exit watchers run on the
// elements themselves (`beginEnter`/`whenSettled`); Vue owns the region.
// The exit is settled by the DOM, not by the primitive.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { toastPrimitive, toastStatusGlyph } from "@bevelo/core/primitives/toast";
import type { ToastMessage } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNode } from "./describe";

const NO_MESSAGES: readonly ToastMessage[] = [];

export const Toast = defineComponent({
  name: "Toast",
  inheritAttrs: false,
  props: {
    messages: { type: Array, required: false },
    label: { type: String, default: "Notifications" },
    dismissLabel: { type: String, default: "Dismiss" },
    position: { type: String, default: "bottom-right" },
    schedule: { type: Object, required: false },
    now: { type: Function, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(toastPrimitive, () => ({
      messages: (props.messages as readonly ToastMessage[] | undefined) ?? NO_MESSAGES,
      label: props.label,
      dismissLabel: props.dismissLabel,
      position: props.position,
      onDismiss: attrs["onDismiss"],
      onAction: attrs["onAction"],
      schedule: props.schedule,
      now: props.now,
    }));

    return () => {
      void handle.revision.value;
      const items = (handle.state as unknown as { items?: readonly { id: string; phase?: string; message: ToastMessage }[] }).items ?? [];
      const rendered = items.map((item, index) => {
        const address = { index };
        const icon = renderPart(handle, "icon", { key: `${item.id}-icon` }, [
          descriptionNode(toastStatusGlyph((item as never as { status: string }).status as never) as never, 0) as never,
        ], address);
        const title = renderPart(handle, "title", { key: `${item.id}-title` }, [
          h(Fragment, null, [icon, item.message.title]),
        ], address);
        const description = renderPart(handle, "description", { key: `${item.id}-desc` }, item.message.description, address);
        const ringFill = renderPart(handle, "timer-ring-fill", {
          key: `${item.id}-ringfill`,
          cx: "8",
          cy: "8",
          r: "7",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "2",
          strokeLinecap: "round",
          pathLength: "100",
        }, undefined, address);
        const ring = renderPart(handle, "timer-ring", { key: `${item.id}-ring` }, [
          h("svg", { viewBox: "0 0 16 16", width: "16", height: "16", focusable: "false" }, [
            h("circle", {
              cx: "8",
              cy: "8",
              r: "7",
              fill: "none",
              stroke: "currentColor",
              strokeWidth: "2",
              opacity: "0.25",
            }),
            ringFill,
          ]),
        ], address);
        const action = renderPart(handle, "action", { key: `${item.id}-action` }, item.message.action?.label, address);
        const actions = renderPart(handle, "actions", { key: `${item.id}-actions` }, [
          h(Fragment, null, [ring, action]),
        ], address);
        const progressFill = renderPart(handle, "progress-fill", { key: `${item.id}-pf` }, undefined, address);
        const progress = renderPart(handle, "progress", { key: `${item.id}-progress` }, [progressFill], address);
        const footer = renderPart(handle, "footer", { key: `${item.id}-footer` }, [
          h(Fragment, null, [actions, progress]),
        ], address);
        const close = renderPart(handle, "close", { key: `${item.id}-close` }, "×", address);
        return renderPart(handle, "toast", {
          key: item.id,
        }, [h(Fragment, null, [title, description, footer, close])], address);
      });

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onDismiss" || key === "onAction") continue;
        host[key] = value;
      }
      return renderPart(handle, "root", host, rendered, { portal: true });
    };
  },
});

/** Props for `Toast`. */
export type ToastProps = InstanceType<typeof Toast>["$props"];
