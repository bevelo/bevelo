// The Vue adapter for `NumberInput`: a group holding the decrement button, the
// text field and the increment button, and the hidden input the form submits.
// The primitive and core's bindings own the value, the text, the keys, the
// press-and-hold repeat and the scrub.
//
// @stable — follows semver.

import { defineComponent, h, inject, provide, ref } from "vue";
import type { InjectionKey, PropType } from "vue";
import { focusNumberInput, numberInputPrimitive, startNumberInputScrub } from "@bevelo/core";
import type { NumberInputSetOptions, PrimitiveNumberInputApi } from "@bevelo/core";
import { fieldKey } from "./field-context";
import { usePrimitive, renderPart } from "./headless";
import type { HeadlessHandle } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(numberInputPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

/** The number input a scrub area inside it renders its part from. */
const scrubTargetKey: InjectionKey<HeadlessHandle<never, never, never>> = Symbol("number-input-scrub");

type StepOptions = number | (NumberInputSetOptions & { readonly large?: boolean });

const stepCall = (api: PrimitiveNumberInputApi, direction: 1 | -1, options: StepOptions | undefined): boolean =>
  typeof options === "number"
    ? api.step(direction * options)
    : direction > 0
      ? api.increment(options)
      : api.decrement(options);

export const NumberInput = defineComponent({
  name: "NumberInput",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: [Number, null] as PropType<number | null>, default: undefined },
    defaultValue: { type: [Number, null] as PropType<number | null>, default: undefined },
    min: { type: Number, required: false },
    max: { type: Number, required: false },
    step: { type: Number, required: false },
    largeStep: { type: Number, required: false },
    smallStep: { type: Number, required: false },
    precision: { type: Number, required: false },
    format: { type: [Object, Function] as PropType<Intl.NumberFormatOptions | ((value: number) => string)>, required: false },
    parse: { type: Function as PropType<(text: string) => number | undefined>, required: false },
    locale: { type: String, required: false },
    wheel: { type: Boolean, default: false },
    disabled: { type: Boolean, default: undefined },
    readOnly: { type: Boolean, default: false },
    required: { type: Boolean, default: false },
    label: { type: String, default: "" },
    name: { type: String, default: undefined },
    form: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const field = inject(fieldKey, null);
    const handle = usePrimitive(
      numberInputPrimitive,
      schema.bind(props, () => {
        const fieldOptions = field?.instance.options() as { name?: string } | undefined;
        const fieldState = field?.instance.get() as { disabled?: boolean } | undefined;
        return {
          ...(field ? { controlId: field.api.controlId() } : {}),
          ...(props.name === undefined && fieldOptions?.name !== undefined ? { name: fieldOptions.name } : {}),
          ...(props.disabled === undefined && fieldState?.disabled === true ? { disabled: true } : {}),
        };
      }),
    );
    const kernel = handle.api as PrimitiveNumberInputApi;
    expose({
      api: {
        getValue: () => kernel.getValue(),
        setValue: (next: number | null, options?: NumberInputSetOptions) => kernel.setValue(next, options),
        increment: (options?: StepOptions) => stepCall(kernel, 1, options),
        decrement: (options?: StepOptions) => stepCall(kernel, -1, options),
        focus: () => focusNumberInput(kernel),
        scrub: (event: PointerEvent, area: HTMLElement) => startNumberInputScrub(kernel, event, area),
      },
    });
    provide(scrubTargetKey, handle as unknown as HeadlessHandle<never, never, never>);
    return () => {
      const decrement = renderPart(handle, "decrement", { key: "decrement" });
      const control = renderPart(handle, "control", { key: "control" });
      const increment = renderPart(handle, "increment", { key: "increment" });
      const group = renderPart(handle, "group", { key: "group" }, [decrement, control, increment]);
      const hidden = renderPart(handle, "input", { key: "input" });
      return renderPart(handle, "root", { ...attrs }, [...(slots.default?.() ?? []), group, hidden]);
    };
  },
});

/** Props for `NumberInput`. */
export type NumberInputProps = InstanceType<typeof NumberInput>["$props"];

/**
 * Drag across it to change the value. Inside a `NumberInput` it renders the
 * primitive's scrub area; outside, it starts scrubs through `controller`, the
 * number input's exposed `api`. Its default slot receives the part's state.
 */
export const NumberInputScrubArea = defineComponent({
  name: "NumberInputScrubArea",
  inheritAttrs: false,
  props: {
    orientation: { type: String as PropType<"horizontal" | "vertical">, required: false },
    pixelsPerStep: { type: Number, required: false },
    controller: {
      type: Object as PropType<{ scrub(event: PointerEvent, area: HTMLElement): void }>,
      required: false,
    },
    as: { type: String, required: false },
  },
  setup(props, { attrs, slots }) {
    const target = inject(scrubTargetKey, null);
    const element = ref<HTMLElement | null>(null);
    return () => {
      const own: Record<string, unknown> = {
        ...attrs,
        ...(props.orientation === undefined ? {} : { "data-orientation": props.orientation }),
        ...(props.pixelsPerStep === undefined ? {} : { "data-pixels-per-step": props.pixelsPerStep }),
      };
      if (target !== null) {
        const state = (target.instance.part("scrub-area")?.state ?? {}) as Record<string, unknown>;
        return renderPart(target as never, "scrub-area", props.as === undefined ? own : { ...own, tag: props.as }, slots.default?.(state));
      }
      return h(
        props.as ?? "span",
        {
          "data-orientation": "horizontal",
          ...own,
          "data-part": "scrub-area",
          "data-slot": "number-input-scrub-area",
          style: "touch-action:none;user-select:none;-webkit-user-select:none",
          ref: element,
          onPointerdown: (event: PointerEvent) => {
            if (props.controller !== undefined && element.value !== null) {
              props.controller.scrub(event, element.value);
            }
          },
        },
        slots.default?.({}),
      );
    };
  },
});
