// <bevelo-number-input> — strict custom element: a spinbutton with decrement and
// increment buttons, clamped to min/max and rounded to the step and precision.
// Form-associated: the number is submitted in its decimal form.
//
// @stable — follows semver.

import { bindNumberScrub } from "@bevelo/core";
import { numberInputPrimitive } from "@bevelo/core/primitives/number-input";
import type { PrimitiveNumberInputApi } from "@bevelo/core/primitives/number-input";
import { defineStrictElement } from "../strict/element";
import { formField } from "../strict/form-value";

export const UiNumberInputElement = defineStrictElement(numberInputPrimitive, {
  tag: "bevelo-number-input",
  form: formField("value"),
  bindings: {
    // Not a primitive option: the api's `{ large: true }` steps read it.
    largeStep: "number",
  },
  events: {
    onChange: "bevelo-change",
  },
  extendApi: (api: PrimitiveNumberInputApi, host) => {
    const options = (): { step?: number; largeStep?: number } =>
      (host as unknown as { instance: { options(): { step?: number; largeStep?: number } } }).instance.options();
    const stepsFor = (by: number | { readonly large?: boolean } | undefined): number => {
      if (typeof by === "number") return by;
      const step = options().step ?? 1;
      return by?.large === true ? Math.round((options().largeStep ?? step * 10) / (step || 1)) : 1;
    };
    return {
      focus: () => host.querySelector<HTMLElement>("input:not([type='hidden'])")?.focus(),
      increment: (by?: number | { readonly large?: boolean }) => api.step(stepsFor(by)),
      decrement: (by?: number | { readonly large?: boolean }) => api.step(-stepsFor(by)),
      setValue: (next: number | undefined) => api.setValue(next),
      getValue: () => api.value(),
    };
  },
  // Children with `slot="scrub-area"` are scrub areas: a press and drag on one
  // steps the value. While scrubbing it carries `data-scrubbing` and the pointer
  // position as `--bevelo-scrub-x` / `--bevelo-scrub-y`, for a cursor to follow.
  bind: (host, instance) => {
    const areas = [...host.querySelectorAll<HTMLElement>("[slot='scrub-area']")];
    const detach = areas.map((area) =>
      bindNumberScrub(area, {
        step: (steps) => (instance.api as PrimitiveNumberInputApi).step(steps),
        blocked: () => {
          const options = instance.options() as { disabled?: boolean; readOnly?: boolean };
          return options.disabled === true || options.readOnly === true;
        },
        direction: area.getAttribute("data-direction") === "vertical" ? "vertical" : "horizontal",
        pixelsPerStep: Number(area.getAttribute("data-pixels-per-step") ?? "8") || 8,
        onScrub: (state) => {
          area.style.setProperty("--bevelo-scrub-x", `${state.x}px`);
          area.style.setProperty("--bevelo-scrub-y", `${state.y}px`);
        },
      }),
    );
    return () => {
      for (const off of detach) off();
    };
  },
  compose: ({ part, slotted }) => [
    part("root", [...slotted("scrub-area"), part("group", [part("control"), part("decrement"), part("increment")])]),
  ],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-number-input": InstanceType<typeof UiNumberInputElement>;
  }
}
