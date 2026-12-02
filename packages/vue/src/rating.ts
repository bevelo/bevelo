// The Vue adapter for `Rating`: the primitive owns the
// value machine and the half-star arithmetic; the adapter feeds it geometry
// facts through the dom probes; Vue owns the elements. A readOnly star renders
// as a span, an element that cannot be activated.
//
// @stable — follows semver.

import { defineComponent, ref } from "vue";
import type { PrimitiveRatingApi } from "@bevelo/core/primitives/rating";
import { ratingPrimitive } from "@bevelo/core/primitives/rating";
import { usePrimitive, renderPart } from "./headless";
import { hiddenInputPart } from "./form";
import { vueOptions } from "./options";

const schema = vueOptions(ratingPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

const STAR = "★";

export const Rating = defineComponent({
  name: "Rating",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: Number, required: false },
    max: { type: Number, required: false },
    readOnly: { type: Boolean, required: false },
    disabled: { type: Boolean, required: false },
    allowHalf: { type: Boolean, required: false },
    label: { type: String, required: false },
    name: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(ratingPrimitive, schema.bind(props, () => ({
      value: props.value ?? 0,
      max: props.max ?? 5,
      readOnly: props.readOnly === true,
      disabled: props.disabled === true,
      allowHalf: props.allowHalf === true,
      label: props.label ?? "Rating",
      name: props.name ?? "",
    })));
    const root = ref<HTMLElement | null>(null);
    const kernel = handle.api as PrimitiveRatingApi;
    expose({
      api: {
        get value() {
          return kernel.value;
        },
        get previewed() {
          return kernel.previewed;
        },
        setValue: (next: number | null) => kernel.setValue(next ?? 0),
        preview: (index: number | null) => kernel.preview(index),
        getValue: () => kernel.value,
        focus: () => root.value?.focus(),
      },
    });
    return () => {
      const state = handle.state as { max?: number; readOnly?: boolean };
      const stars = [];
      for (let index = 0; index < (state.max ?? 5); index += 1) {
        stars.push(
          renderPart(
            handle,
            "star",
            state.readOnly === true
              ? { key: "star:" + String(index), tag: "span" }
              : { key: "star:" + String(index) },
            slots.star?.(handle.part("star", { index })?.state ?? {}) ?? STAR,
            { index },
          ),
        );
      }
      const host: Record<string, unknown> = {
        ...attrs,
        ref: (node: unknown) => {
          root.value = node as HTMLElement | null;
        },
      };
      return renderPart(handle, "root", host, [...stars, hiddenInputPart(handle, "input")]);
    };
  },
});

/** Props for `Rating`. */
export type RatingProps = InstanceType<typeof Rating>["$props"];
