// The Vue adapter for `OtpInput` on the headless path: the primitive owns the
// per-cell value machine; the wrapper composes the cells into groups with
// separators, carries out focus requests once the cells exist, and re-asserts
// a refused character back to the state's cell text (the primitive refuses
// without a state change, so the DOM would otherwise keep the typed letter).
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { otpInputPrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import type { HeadlessHandle } from "./headless";
import { hiddenInputPart } from "./form";

type Handle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** One cell of the OTP code. */
function cellNode(handle: Handle, index: number): ReturnType<typeof renderPart> {
  return renderPart(handle as never, "cell", {}, undefined, { index });
}

export const OtpInput = defineComponent({
  name: "OtpInput",
  inheritAttrs: false,
  props: {
    value: { type: String, required: false },
    length: { type: Number, default: 6 },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    label: { type: String, default: "One-time code" },
    name: { type: String, default: "" },
    type: { type: String, default: "numeric" },
    id: { type: String, required: false },
    groupSize: { type: Number, default: 0 },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(otpInputPrimitive, () => ({
      value: props.value,
      length: props.length,
      disabled: props.disabled,
      readOnly: props.readOnly,
      label: props.label,
      name: props.name,
      type: props.type,
      onComplete: attrs["onComplete"],
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
      id: props.id,
      groupSize: props.groupSize,
    }));

    return () => {
      const state = handle.state as unknown as { length?: number; groupSize?: number };
      const count = state.length ?? props.length;
      const groupSize = state.groupSize ?? props.groupSize;
      const cells = Array.from({ length: count }, (_, index) =>
        cellNode(handle as unknown as Handle, index),
      );

      let content: unknown[];
      if (groupSize > 0 && count > groupSize) {
        const runs: unknown[] = [];
        for (let start = 0, run = 0; start < count; start += groupSize, run += 1) {
          if (run > 0) {
            runs.push(
              renderPart(handle as never, "separator", { key: `separator-${run}` }, "–", { index: run }),
            );
          }
          runs.push(
            renderPart(
              handle as never,
              "group",
              { key: `group-${run}` },
              cells.slice(start, start + groupSize) as never,
              { index: run },
            ),
          );
        }
        content = runs;
      } else {
        content = cells;
      }

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onComplete" || key === "onChange" || key === "onValueChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        ...(content as never[]),
        hiddenInputPart(handle as never, "input"),
      ]);
    };
  },
});

/** Props for `OtpInput`. */
export type OtpInputProps = InstanceType<typeof OtpInput>["$props"];
