// The Vue adapter for `SegmentedControl`: the primitive
// owns the selection machine and the roving tab stop; Vue owns the elements
// and focus movement. The chained keydown runs after the primitive's, so a
// prevented default means the tab stop already names the segment to focus.
//
// @stable — follows semver.

import { defineComponent, h, onBeforeUnmount, onMounted, ref } from "vue";
import { bindSegmentedIndicator, segmentedControlPrimitive } from "@bevelo/core";
import type { PrimitiveSegmentedControlApi, PrimitiveSegmentedControlItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

/**
 * The imperative half of a `SegmentedControl`: the primitive's api plus
 * `setValue`, which selects through the same path a click takes (an empty or
 * null value selects nothing).
 */
export type SegmentedControlApi = PrimitiveSegmentedControlApi & {
  setValue(value: string | null): void;
};

/**
 * The sliding indicator: a decoration under the checked segment, measured by
 * the shared binding into `--segmented-control-indicator-*` custom properties.
 * Place it inside a composed group, or set `indicator` on the whole component.
 */
export const SegmentedControlIndicator = defineComponent({
  name: "SegmentedControlIndicator",
  setup() {
    const element = ref<HTMLElement | null>(null);
    let stop: (() => void) | undefined;
    onMounted(() => {
      if (element.value !== null) stop = bindSegmentedIndicator(element.value);
    });
    onBeforeUnmount(() => stop?.());
    return () =>
      h("span", {
        ref: element,
        "data-slot": "segmented-control-indicator",
        "data-part": "indicator",
        "aria-hidden": "true",
      });
  },
});

const schema = vueOptions(segmentedControlPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

export const SegmentedControl = defineComponent({
  name: "SegmentedControl",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: String, required: false },
    defaultValue: { type: String, required: false },
    disabled: { type: Boolean, default: false },
    orientation: { type: String, default: "horizontal" },
    label: { type: String, default: "" },
    items: { type: Array, default: () => [] },
    /** Renders the measured sliding indicator after the segments. */
    indicator: { type: Boolean, default: false },
  },
  emits: schema.emits,
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(segmentedControlPrimitive, schema.bind(props, () => ({
      defaultValue: props.defaultValue ?? "",
    })));
    const raw = handle.api as unknown as PrimitiveSegmentedControlApi;
    const api: SegmentedControlApi = Object.assign(Object.create(raw) as PrimitiveSegmentedControlApi, {
      setValue: (next: string | null) => raw.select(next ?? ""),
    });
    expose({ api });
    return () => {
      const rows = (props.items as readonly PrimitiveSegmentedControlItem[]).map((item, index) =>
        renderPart(handle, "control-item", { key: item.value }, item.label, { index }),
      );
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "ref") continue;
        host[key] = value;
      }
      // The hidden input a named control submits; nothing without a name.
      const carrier = renderPart(handle, "input", { key: "input" });
      const children = props.indicator
        ? [...rows, h(SegmentedControlIndicator, { key: "indicator" }), carrier]
        : [...rows, carrier];
      return renderPart(handle, "root", host, children);
    };
  },
});

/** Props for `SegmentedControl`. */
export type SegmentedControlProps = InstanceType<typeof SegmentedControl>["$props"];
