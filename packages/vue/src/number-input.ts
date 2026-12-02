// The Vue adapter for `NumberInput`: the primitive owns
// the value machine and the step arithmetic; the wrapper binds `createRepeat`
// to each stepper button's element.
// A repeat tick focuses the field and steps.
//
// @stable — follows semver.

import { defineComponent, h, inject, onBeforeUnmount, onMounted, provide, ref } from "vue";
import type { InjectionKey, PropType } from "vue";
import { bindNumberScrub, numberInputPrimitive } from "@bevelo/core";
import type { NumberScrubState, PrimitiveNumberInputApi } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { hiddenInputPart } from "./form";
import { vueOptions } from "./options";

const schema = vueOptions(numberInputPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

/** What a scrub area inside a number input steps through. */
interface ScrubTarget {
  step(steps: number): void;
  blocked(): boolean;
}

const scrubTargetKey: InjectionKey<ScrubTarget> = Symbol("number-input-scrub");

/** Whole steps for an `increment`/`decrement` call: a count, one large step, or one step. */
function stepsFor(options: number | { readonly large?: boolean } | undefined, step: number, largeStep: number): number {
  if (typeof options === "number") return options;
  return options?.large === true ? Math.round(largeStep / (step || 1)) : 1;
}

export const NumberInput = defineComponent({
  name: "NumberInput",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: [Number, String], required: false },
    defaultValue: { type: [Number, String], required: false },
    min: { type: Number, required: false },
    max: { type: Number, required: false },
    step: { type: Number, required: false },
    precision: { type: Number, required: false },
    disabled: { type: Boolean, default: false },
    readOnly: { type: Boolean, default: false },
    label: { type: String, default: "" },
    name: { type: String, default: "" },
    format: { type: Function, required: false },
    parse: { type: Function, required: false },
    /** The steps one `{ large: true }` api call moves; defaults to ten steps. */
    largeStep: { type: Number, required: false },
    /** The id of a form elsewhere in the page that the hidden carrier joins. */
    form: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(numberInputPrimitive, schema.bind(props));
    const kernel = handle.api as PrimitiveNumberInputApi;
    const control = ref<HTMLElement | null>(null);
    const step = (): number => props.step ?? 1;
    const largeStep = (): number => props.largeStep ?? step() * 10;
    expose({
      api: {
        focus: () => control.value?.focus(),
        increment: (options?: number | { readonly large?: boolean }) => kernel.step(stepsFor(options, step(), largeStep())),
        decrement: (options?: number | { readonly large?: boolean }) => kernel.step(-stepsFor(options, step(), largeStep())),
        setValue: (next: number | undefined) => kernel.setValue(next),
        getValue: () => (handle.instance.get() as { value?: number }).value,
      },
    });
    provide(scrubTargetKey, {
      step: (steps) => kernel.step(steps),
      blocked: () => props.disabled || props.readOnly,
    });
    return () => {
      const controlNode = renderPart(handle, "control", {
        key: "control",
        ref: (node: unknown) => {
          control.value = node as HTMLElement | null;
        },
      });
      const decrement = renderPart(handle, "decrement", { key: "decrement" });
      const increment = renderPart(handle, "increment", { key: "increment" });
      const group = renderPart(handle, "group", { key: "group" }, [controlNode, decrement, increment]);
      const host: Record<string, unknown> = { ...attrs };
      const carrier = hiddenInputPart(handle, "input", undefined, props.form === undefined ? undefined : { form: props.form });
      return renderPart(handle, "root", host, [...(slots.default?.() ?? []), group, carrier]);
    };
  },
});

/** Props for `NumberInput`. */
export type NumberInputProps = InstanceType<typeof NumberInput>["$props"];

/**
 * A scrub area inside a `NumberInput`: pressing on it and dragging steps the
 * value. Its default slot receives `{ scrubbing, x, y }`, the pointer position
 * a cursor follows.
 */
export const NumberInputScrubArea = defineComponent({
  name: "NumberInputScrubArea",
  props: {
    direction: { type: String as PropType<"horizontal" | "vertical">, default: "horizontal" },
    pixelsPerStep: { type: Number, default: 8 },
  },
  setup(props, { slots }) {
    const target = inject(scrubTargetKey, null);
    const element = ref<HTMLElement | null>(null);
    const scrub = ref<NumberScrubState>({ scrubbing: false, x: 0, y: 0 });
    let detach: (() => void) | undefined;
    onMounted(() => {
      if (target === null || element.value === null) return;
      detach = bindNumberScrub(element.value, {
        step: (steps) => target.step(steps),
        blocked: () => target.blocked(),
        direction: props.direction,
        pixelsPerStep: props.pixelsPerStep,
        onScrub: (state) => {
          scrub.value = state;
        },
      });
    });
    onBeforeUnmount(() => detach?.());
    return () => h("div", { ref: element, "data-slot": "number-input-scrub-area" }, slots.default?.(scrub.value));
  },
});
