// <bevelo-otp-input> — strict custom element: one cell per character, split into
// groups by `group-size`. `bevelo-complete` reports the full code. Form-associated:
// the code is submitted under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { otpInputPrimitive } from "@bevelo/core/primitives/otp-input";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiOtpInputElement = defineStrictElement(otpInputPrimitive, {
  tag: "bevelo-otp-input",
  form: formField("value", "cells", (raw) => (Array.isArray(raw) ? raw.join("") : raw)),
  events: {
    onComplete: "bevelo-complete",
    onChange: "bevelo-change",
  },
  compose: ({ part, instance }) => {
    const state = instance.get() as { length: number; groupSize: number };
    const cells = Array.from({ length: state.length }, (_, index) => part("cell", [], {}, { index }));
    if (!(state.groupSize > 0 && state.length > state.groupSize)) return [part("root", cells)];
    const runs: Child[] = [];
    for (let start = 0, run = 0; start < state.length; start += state.groupSize, run += 1) {
      if (run > 0) runs.push(part("separator", ["–"], {}, { index: run }));
      runs.push(part("group", cells.slice(start, start + state.groupSize), {}, { index: run }));
    }
    return [part("root", runs)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-otp-input": InstanceType<typeof UiOtpInputElement>;
  }
}
