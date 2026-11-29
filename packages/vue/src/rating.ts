// The Vue adapter for `Rating` on the headless path: the primitive owns the
// value machine and the half-star arithmetic; the adapter feeds it geometry
// facts through the dom probes; Vue owns the elements. A readOnly star renders
// as a span, an element that cannot be activated.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { ratingPrimitive } from "@ui-kit/core/primitives/rating";
import { ratingStarFractionForPress, ratingStarIndexForInput } from "@ui-kit/dom";
import { usePrimitive, renderPart } from "./headless";
import { hiddenInputPart } from "./form";

const STAR = "★";

export const Rating = defineComponent({
  name: "Rating",
  inheritAttrs: false,
  props: {
    value: { type: Number, required: false },
    max: { type: Number, required: false },
    readOnly: { type: Boolean, required: false },
    disabled: { type: Boolean, required: false },
    allowHalf: { type: Boolean, required: false },
    label: { type: String, required: false },
    name: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(ratingPrimitive, () => ({
      value: props.value ?? 0,
      max: props.max ?? 5,
      readOnly: props.readOnly === true,
      disabled: props.disabled === true,
      allowHalf: props.allowHalf === true,
      label: props.label ?? "Rating",
      name: props.name ?? "",
      starIndexForInput: ratingStarIndexForInput,
      starFractionForPress: ratingStarFractionForPress,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));
    return () => {
      const state = handle.state as { max?: number; readOnly?: boolean };
      const stars = [];
      for (let index = 0; index < (state.max ?? 5); index += 1) {
        stars.push(
          renderPart(
            handle as never,
            "star",
            state.readOnly === true
              ? { key: "star:" + String(index), tag: "span" }
              : { key: "star:" + String(index) },
            STAR,
            { index },
          ),
        );
      }
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [...stars, hiddenInputPart(handle as never, "input")] as never);
    };
  },
});

/** Props for `Rating`. */
export type RatingProps = InstanceType<typeof Rating>["$props"];
