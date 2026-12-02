// The Vue adapter for `Steps` on the headless path: derives completed, current,
// and upcoming steps from data and switches each step element between `<div>`
// and `<button>` when `onSelect` is supplied.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent } from "vue";
import { stepsPrimitive } from "@bevelo/core";
import type { StepItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";

const EMPTY_ITEMS: readonly StepItem[] = [];
const STEPS_STRIP = ["onSelect"] as const;

function stripOwnedAttrs(attrs: Record<string, unknown>, owned: readonly string[]): Record<string, unknown> {
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (owned.includes(key)) continue;
    host[key] = value;
  }
  return host;
}

export const Steps = defineComponent({
  name: "Steps",
  inheritAttrs: false,
  props: {
    items: { type: Array, required: false },
    current: { type: String, required: false },
    orientation: { type: String, required: false },
    label: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(stepsPrimitive, () => {
      const options: Record<string, unknown> = {};
      if (props.items !== undefined) options["items"] = props.items;
      if (props.current !== undefined) options["current"] = props.current;
      if (props.orientation !== undefined) options["orientation"] = props.orientation;
      if (props.label !== undefined) options["label"] = props.label;
      if (attrs["onSelect"] !== undefined) options["onSelect"] = attrs["onSelect"];
      return options;
    });

    return () => {
      void handle.revision.value;
      const items = (props.items as readonly StepItem[] | undefined) ?? EMPTY_ITEMS;
      const interactive = attrs["onSelect"] !== undefined;

      const trail = items.map((item, index) => {
        const indicator = renderPart(
          handle as never,
          "indicator",
          { key: "indicator" },
          String(index + 1),
          { index },
        );
        const label = renderPart(
          handle as never,
          "label",
          { key: "label" },
          item.label,
          { index },
        );
        const description = renderPart(
          handle as never,
          "description",
          { key: "description" },
          item.description,
          { index },
        );
        const labels = renderPart(
          handle as never,
          "labels",
          { key: "labels" },
          [label, description] as never,
          { index },
        );
        const step = renderPart(
          handle as never,
          "step",
          { key: "step", tag: interactive ? "button" : "div" },
          [indicator, labels] as never,
          { index },
        );
        return renderPart(
          handle as never,
          "item",
          { key: item.id || index },
          step,
          { index },
        );
      });

      const list = renderPart(handle as never, "list", { key: "list" }, trail as never);
      return renderPart(handle as never, "root", stripOwnedAttrs(attrs, STEPS_STRIP), list);
    };
  },
});

export {
  StepsDescription,
  StepsIndicator,
  StepsLabel,
  StepsLabels,
  StepsStep,
} from "./steps-parts";

/** Props for `Steps`. */
export type StepsProps = InstanceType<typeof Steps>["$props"];
