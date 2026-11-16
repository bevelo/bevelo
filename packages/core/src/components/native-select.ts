// A native select: the browser's own dropdown with the kit's label and styling.
//
// The element is a real <select>, not a popup the kit paints. A host that needs a
// menu it controls uses select or combobox; this one exists because the browser's
// picker is the only control that behaves natively on a phone, inside a form, and
// in a desktop shell, and a native picker cannot be replaced by a listbox without
// losing that. The rejected alternative was to make every select a popup: it is
// the wrong control for a country code behind a system picker.
//
// The value follows the same rule as input: the host's when it passes one, ours
// otherwise, and the DOM is written only when it differs so re-rendering does not
// move the selection.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { defineComponent, prop } from "../component";
import { instanceIdFor, lazyInstanceId } from "../id";
import type { Description } from "../render";
import { labelParts } from "./label";

export interface NativeSelectOption {
  readonly value: string;
  readonly label: string;
  /** A disabled option is visible and announced but cannot be chosen. */
  readonly disabled?: boolean;
}

export const nativeSelect = defineComponent({
  name: "native-select",
  props: {
    options: prop.list<NativeSelectOption>([]),
    /** Controlled value. When left out, the select keeps its own copy. */
    value: prop.data<string>(),
    defaultValue: prop.text(""),
    /** The visible caption; it names the control through label/for. */
    label: prop.text(""),
    /** A prompt shown while nothing is chosen; "" means no prompt option. */
    placeholder: prop.text(""),
    disabled: prop.boolean(false),
    required: prop.boolean(false),
    invalid: prop.boolean(false),
    name: prop.text(""),
    /** The control's id. Pass it for a stable id; generated when absent. */
    id: prop.text(""),
    describedBy: prop.text(""),
    size: prop.choice(["sm", "default"] as const, "default"),
    onChange: prop.fn<(value: string) => void>().aliasedAs("onValueChange"),
  },
  setup({ props, scope, signal }) {
    let control: HTMLSelectElement | undefined;
    const autoId = lazyInstanceId("native-select");
    const internal = signal(props.peek().value ?? props.peek().defaultValue);

    const readValue = (): string => props.peek().value ?? internal.peek();
    const controlId = (): string => instanceIdFor(props.peek().id, autoId);

    /** Writes the value only when it differs, so a host update that changes
     * nothing does not reset the browser's own picker state. */
    const syncDom = (): void => {
      if (control !== undefined && control.value !== readValue()) {
        control.value = readValue();
      }
    };

    scope.effect(() => {
      const p = props();
      const next = p.value ?? internal();
      if (control !== undefined && control.value !== next) {
        control.value = next;
      }
    });

    return {
      api: {
        value(): string {
          return readValue();
        },
        focus(): void {
          control?.focus();
        },
      },
      mount(element) {
        control = element.querySelector("select") ?? undefined;
        syncDom();
        return () => {
          control = undefined;
        };
      },
      view() {
        const p = props();
        const id = controlId();
        const current = p.value ?? internal();
        // A prompt is offered only when the host asked for one and no option
        // already holds the empty value: two options answering to "" would make
        // the control's value ambiguous.
        const prompt: Description | null =
          p.placeholder !== "" && !p.options.some((option) => option.value === "")
            ? {
                tag: "option",
                key: "__prompt",
                attrs: { value: "", disabled: true },
                children: [p.placeholder],
              }
            : null;
        const options: Description[] = p.options.map((option) => ({
          tag: "option",
          key: option.value,
          attrs: {
            value: option.value,
            disabled: option.disabled === true ? true : undefined,
            "data-slot": "native-select-option",
          },
          children: [option.label],
        }));
        const select: Description = {
          tag: "select",
          attrs: {
            id,
            name: p.name === "" ? undefined : p.name,
            disabled: p.disabled ? true : undefined,
            required: p.required ? true : undefined,
            "aria-invalid": p.invalid ? "true" : undefined,
            "aria-describedby": p.describedBy === "" ? undefined : p.describedBy,
            "data-slot": "native-select",
            "data-size": p.size,
            "data-disabled": p.disabled ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
          },
          on: {
            change: (event) => {
              if (!(event.target instanceof HTMLSelectElement)) {
                return;
              }
              const next = event.target.value;
              if (p.value === undefined) {
                internal.set(next);
              }
              props.peek().onChange?.(next);
              syncDom();
            },
          },
          children: [prompt, ...options],
        };
        return {
          tag: "div",
          attrs: {
            "data-slot": "native-select-wrapper",
            "data-size": p.size,
            "data-disabled": p.disabled ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
          },
          children: [
            p.label === ""
              ? null
              : labelParts({
                  text: p.label,
                  controlId: id,
                  required: p.required,
                  disabled: p.disabled,
                  slot: "native-select-label",
                  part: "label",
                }),
            select,
            // The chevron is paint: a native select draws its own affordance on
            // some platforms, and this one is hidden from the tree so the
            // control is announced once.
            {
              tag: "span",
              attrs: {
                "data-slot": "native-select-icon",
                "data-part": "icon",
                "aria-hidden": "true",
              },
              children: ["\u25be"],
            },
          ],
        };
      },
    };
  },
});
