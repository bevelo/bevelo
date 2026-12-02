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
import { vueOptions } from "./options";

const schema = vueOptions(stepsPrimitive, {
  modelValue: ["current", "onSelect"],
  current: ["current", "onSelect"],
});

const EMPTY_ITEMS: readonly StepItem[] = [];

export const Steps = defineComponent({
  name: "Steps",
  inheritAttrs: false,
  props: {
    ...schema.props,
    items: { type: Array, required: false },
    current: { type: String, required: false },
    orientation: { type: String, required: false },
    label: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(stepsPrimitive, schema.bind(props, () => {
      const options: Record<string, unknown> = {};
      if (props.items !== undefined) options["items"] = props.items;
      if (props.current !== undefined) options["current"] = props.current;
      if (props.orientation !== undefined) options["orientation"] = props.orientation;
      if (props.label !== undefined) options["label"] = props.label;
      return options;
    }));

    return () => {
      void handle.revision.value;
      const items = (props.items as readonly StepItem[] | undefined) ?? EMPTY_ITEMS;
      const interactive = handle.instance.options().onSelect !== undefined;

      const trail = items.map((item, index) => {
        const indicator = renderPart(
          handle,
          "indicator",
          { key: "indicator" },
          String(index + 1),
          { index },
        );
        const label = renderPart(
          handle,
          "label",
          { key: "label" },
          item.label,
          { index },
        );
        const description = renderPart(
          handle,
          "description",
          { key: "description" },
          item.description,
          { index },
        );
        const labels = renderPart(
          handle,
          "labels",
          { key: "labels" },
          [label, description],
          { index },
        );
        const step = renderPart(
          handle,
          "step",
          { key: "step", tag: interactive ? "button" : "div" },
          [indicator, labels],
          { index },
        );
        return renderPart(
          handle,
          "item",
          { key: item.id || index },
          step,
          { index },
        );
      });

      const list = renderPart(handle, "list", { key: "list" }, trail);
      return renderPart(handle, "root", { ...attrs }, list);
    };
  },
});

export {
  StepsDescriptionPart,
  StepsIndicatorPart,
  StepsLabelPart,
  StepsLabelsPart,
  StepsStepPart,
} from "./steps-parts";

/** Props for `Steps`. */
export type StepsProps = InstanceType<typeof Steps>["$props"];
