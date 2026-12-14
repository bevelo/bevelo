// A native select primitive: the browser's own <select>, headless.
//
// The element is still a real `<select>`; the browser paints the list, owns the
// keyboard, and submits the form. What moves here is the state and the wiring:
// the value (controlled or the instance's own), the id the caption is wired to,
// the disabled/required/invalid/size hooks, and the `change` listener that
// reports the value the browser produced.
//
// The options are *content*, and a kernel slot carries attributes, not children,
// so the adapter renders `<option>` elements — including the
// placeholder prompt, whose rule (a prompt exists only when the host asked for
// one and no option already holds "") reads the same options the adapter has.
// The primitive publishes the `<select>` itself, the wrapper/caption parts and
// the painted chevron, so a host that composes the surface places each piece.
//
// The caption comes from `labelParts` in ./label-logic, the one producer that
// `field`, `label` and this component share, and `[data-slot="native-select"]`
// is the `<select>` the stylesheet draws.
//
// Ids: the host's `id` wins. Without one, the adapter's `idSeed` (React's useId,
// Solid's createUniqueId) makes a stable id that a server render and its
// hydration agree on; a host that uses the factory directly gets a creation
// counter instead. The caption's `for` points at whichever id the control got,
// which is what keeps the two associated in every case.
//
// @stable

import { labelParts } from "./label-logic";
import type { NativeSelectOption } from "./native-select-logic";
import { definePrimitive } from "../primitive";
import { generateId } from "../id";
import type { SlotDefinition } from "../primitive";
import type { AttrValue, Description } from "../description";

export type PrimitiveNativeSelectSize = "sm" | "default";

export type PrimitiveNativeSelectOptions = {
  /** The options the browser paints. Rendered by the adapter, not here. */
  options?: readonly NativeSelectOption[];
  /** Controlled value. Left out, the select keeps its own copy. */
  value?: string;
  defaultValue?: string;
  /** The visible caption; it names the control through label/for. */
  label?: string;
  /** A prompt shown while nothing is chosen; "" means no prompt option. */
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  name?: string;
  /** The control's id. Pass it for a stable id; generated when absent. */
  id?: string;
  /** Ids for the description the control points at with aria-describedby. */
  describedBy?: string;
  size?: PrimitiveNativeSelectSize;
  /** The adapter's stable id seed, used only when `id` is absent. */
  idSeed?: string;
  /** Reports the chosen value. */
  onChange?: (value: string) => void;
};

export type PrimitiveNativeSelectState = {
  /** The value in effect: the host's when controlled, the instance's otherwise. */
  value: string;
  /** The control's id, the caption's `for` and the generated fallback. */
  controlId: string;
  /** Whether the instance was created with visible text. */
  labelled: boolean;
  size: PrimitiveNativeSelectSize;
  disabled: boolean;
  required: boolean;
  invalid: boolean;
};

export type PrimitiveNativeSelectApi = {
  /** The value currently in effect. */
  value(): string;
  /**
   * Chooses an option by its value, or by its label when no value matches.
   * Throws for text that names no option, rather than leaving the browser to
   * fall back to another one.
   */
  setValue(value: string): void;
};

function controlIdOf(options: PrimitiveNativeSelectOptions): string {
  if (options.id !== undefined && options.id !== "") {
    return options.id;
  }
  return generateId("native-select", options.idSeed);
}

const NO_OPTIONS: readonly NativeSelectOption[] = [];

function optionsOf(options: PrimitiveNativeSelectOptions): readonly NativeSelectOption[] {
  return options.options ?? NO_OPTIONS;
}

/**
 * The option value `requested` names. Options rendered by the host as children
 * are not in the list, so an empty list accepts the text as it is.
 */
function optionValueOf(options: PrimitiveNativeSelectOptions, requested: string): string {
  const list = optionsOf(options);
  if (list.length === 0 || (requested === "" && (options.placeholder ?? "") !== "")) {
    return requested;
  }
  const match =
    list.find((option) => option.value === requested) ??
    list.find((option) => option.label === requested);
  if (match === undefined) {
    const names = list.map((option) => `"${option.label}" (${option.value})`).join(", ");
    throw new Error(`"${requested}" is not an option of this select; the options are ${names}`);
  }
  return match.value;
}

const SIZES: readonly PrimitiveNativeSelectSize[] = ["sm", "default"];

function sizeOf(value: PrimitiveNativeSelectSize | undefined): PrimitiveNativeSelectSize {
  return value !== undefined && SIZES.includes(value) ? value : "default";
}

/** The caption element, built by the one label producer the kit has. */
function captionFor(
  state: PrimitiveNativeSelectState,
  options: PrimitiveNativeSelectOptions,
): Description {
  return labelParts({
    text: options.label ?? "",
    controlId: state.controlId,
    required: state.required,
    disabled: state.disabled,
    slot: "native-select-label",
    part: "label",
  });
}

/** The marker child `labelParts` adds, kept so its tag and ARIA stay its own. */
function markerFor(caption: Description): Description | undefined {
  const candidate = caption.children?.[1];
  if (candidate === null || candidate === undefined || typeof candidate !== "object") {
    return undefined;
  }
  return candidate;
}

export const nativeSelectPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveNativeSelectOptions,
  PrimitiveNativeSelectState,
  PrimitiveNativeSelectApi
>({
  name: "native-select",
  defaults: {
    // An empty list, not a shared mutable one: the definition's defaults are
    // copied into every instance.
    options: [],
    defaultValue: "",
    label: "",
    placeholder: "",
    disabled: false,
    required: false,
    invalid: false,
    name: "",
    id: "",
    describedBy: "",
    size: "default",
    idSeed: "",
  },
  options: {
    options: "list",
    value: "string",
    defaultValue: "string",
    label: "string",
    placeholder: "string",
    disabled: "boolean",
    required: "boolean",
    invalid: "boolean",
    name: "string",
    id: "id",
    describedBy: "string",
    size: "string",
    idSeed: "id",
    onChange: "callback",
  },
  controlled: ["value"],
  state: (options) => ({
    value: options.value ?? options.defaultValue ?? "",
    controlId: controlIdOf(options),
    // The caption can appear and disappear; the root is a `div` in either
    // shape, so unlike the switch's label row there is no element to replace.
    labelled: (options.label ?? "") !== "",
    size: sizeOf(options.size),
    disabled: options.disabled === true,
    required: options.required === true,
    invalid: options.invalid === true,
  }),
  sync: (options, state) => ({
    // The id follows the host's prop; clearing it keeps the id the instance was
    // created with rather than leaving the caption pointing at nothing.
    controlId:
      options.id !== undefined && options.id !== "" ? options.id : state.controlId,
    labelled: (options.label ?? "") !== "",
    size: sizeOf(options.size),
    disabled: options.disabled === true,
    required: options.required === true,
    invalid: options.invalid === true,
  }),
  api: ({ get, set, emit, options }) => ({
    value() {
      return get().value;
    },
    setValue(requested) {
      const value = optionValueOf(options(), requested);
      set({ value });
      // The browser only fires `change` for a real change, so a listener call is
      // already the report.
      emit("onChange", value);
    },
  }),
  slots: (state, options): Record<string, SlotDefinition<
    PrimitiveNativeSelectOptions,
    PrimitiveNativeSelectState,
    PrimitiveNativeSelectApi
  >> => {
    const caption = captionFor(state, options);
    const marker = markerFor(caption);
    return {
      // The frame the stylesheet draws around the control and its chevron.
      root: {
        tag: "div",
        selects: (current) => [current.size, current.disabled, current.invalid, current.value],
        state: (current) => ({
          value: current.value,
          size: current.size,
          disabled: current.disabled,
          invalid: current.invalid,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          "data-slot": "native-select-wrapper",
          "data-size": current.size,
          "data-disabled": current.disabled ? "" : undefined,
          "data-invalid": current.invalid ? "" : undefined,
        }),
      },
      // The caption: literally the element `labelParts` produced, so `for`,
      // the required marker and the disabled click guard cannot drift.
      label: {
        tag: caption.tag,
        when: (current) => current.labelled,
        selects: (current, opts) => [
          current.labelled,
          opts.label,
          current.controlId,
          current.required,
          current.disabled,
        ],
        state: (current) => ({ value: current.value }),
        attrs: () => caption.attrs ?? {},
        on: () => caption.on ?? {},
      },
      // The asterisk, hidden from the accessible name: "Country star" is not the
      // label, "Country" is.
      "required-marker": {
        tag: marker?.tag ?? "span",
        when: (current) => current.labelled && current.required,
        selects: (current) => [current.labelled && current.required],
        attrs: () => marker?.attrs ?? {},
      },
      select: {
        tag: "select",
        selects: (current, opts) => [
          current.controlId,
          opts.name,
          current.disabled,
          current.required,
          current.invalid,
          opts.describedBy,
          current.size,
          current.value,
        ],
        state: (current) => ({
          value: current.value,
          size: current.size,
          disabled: current.disabled,
          required: current.required,
          invalid: current.invalid,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          id: current.controlId,
          name: options.name === "" ? undefined : options.name,
          disabled: current.disabled ? true : undefined,
          required: current.required ? true : undefined,
          "aria-invalid": current.invalid ? "true" : undefined,
          "aria-describedby": (options.describedBy ?? "") === "" ? undefined : options.describedBy,
          "data-slot": "native-select",
          "data-size": current.size,
          "data-disabled": current.disabled ? "" : undefined,
          "data-invalid": current.invalid ? "" : undefined,
          // The live value, so a controlled host's update and the adapter's own
          // re-render both land on the control the browser draws.
          value: current.value,
        }),
        on: (_current, _options, ctx) => ({
          change: (event) => {
            // Read the value the browser produced rather than re-deriving it:
            // the control's own picker state is the truth at this moment.
            const target = event.target as { value?: unknown } | null;
            if (target === null || typeof target.value !== "string") {
              return;
            }
            ctx.api.setValue(target.value);
            // A controlled host that refuses the gesture leaves state behind
            // the DOM; re-assert it here, because an adapter-chained listener
            // would run before this one and revert the pick before it was read.
            const accepted = ctx.api.value();
            if (target.value !== accepted) {
              target.value = accepted;
            }
          },
        }),
      },
      // Paint, not information: a native select draws its own affordance on some
      // platforms, and this one is hidden from the tree so the control is
      // announced once.
      icon: {
        tag: "span",
        selects: () => [],
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "native-select-icon",
          "data-part": "icon",
          "aria-hidden": "true",
        }),
      },
    };
  },
  agent: {
    actions: {
      setValue: { args: { value: "string" } },
    },
  },
});

/** The options a select paints, with the prompt rule applied. Adapters use it so
 * the browser and the primitive agree about which option answers "". */
export function nativeSelectPrompt(
  options: PrimitiveNativeSelectOptions,
): string | undefined {
  const placeholder = options.placeholder ?? "";
  if (placeholder === "") {
    return undefined;
  }
  return optionsOf(options).some((option) => option.value === "")
    ? undefined
    : placeholder;
}
