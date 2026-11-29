// A label, as a primitive: the words beside a control, a required marker, and
// the one behaviour a label element needs that the browser does not give away —
// a click must not reach a disabled control.
//
// The `<label>` element is still built by `labelParts` in
// components/label.ts, because `field` and `native-select` render the same
// element as a caption and must not drift from it. This module only says which
// parts a headless adapter may place: the root (with its `for`, `data-required`,
// `data-disabled` and click guard) and the marker, which exists exactly while
// the label is required. The text stays host content — the primitive never owns
// words.
//
// @experimental — the primitive shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { labelParts } from "./label-logic";
import { definePrimitive } from "../primitive";
import type { Description } from "../description";

export type PrimitiveLabelOptions = {
  /** The visible words. Never includes the marker: that is added here. */
  label?: string;
  /** The id of the control the label is for. */
  for?: string;
  required?: boolean;
  disabled?: boolean;
};

export type PrimitiveLabelState = {
  text: string;
  controlId: string;
  required: boolean;
  disabled: boolean;
  /** The marker's text, when the label is required. */
  marker: string;
};

function descriptionFor(state: PrimitiveLabelState): Description {
  return labelParts({
    text: state.text,
    controlId: state.controlId,
    required: state.required,
    disabled: state.disabled,
  });
}

/** The marker child `labelParts` adds, kept as a description so its tag and ARIA
 * stay whatever that producer decides. */
function markerFor(description: Description): Description | undefined {
  const candidate = description.children?.[1];
  if (candidate === null || candidate === undefined || typeof candidate !== "object") {
    return undefined;
  }
  return candidate;
}

function markerText(description: Description): string {
  const marker = markerFor(description);
  const text = marker?.children?.[0];
  return typeof text === "string" ? text : "*";
}

function derive(options: PrimitiveLabelOptions): PrimitiveLabelState {
  const text = options.label ?? "";
  const controlId = options["for"] ?? "";
  const required = options.required === true;
  const disabled = options.disabled === true;
  const description = labelParts({ text, controlId, required, disabled });
  return { text, controlId, required, disabled, marker: markerText(description) };
}

export const labelPrimitive = definePrimitive<PrimitiveLabelOptions, PrimitiveLabelState>({
  name: "label",
  defaults: { label: "", for: "", required: false, disabled: false },
  options: {
    label: "string",
    for: "id",
    required: "boolean",
    disabled: "boolean",
  },
  state: derive,
  sync: derive,
  slots: (current) => {
    // One description per call, so the root's tag, attributes and click guard
    // are literally the ones `labelParts` produced — the same element `field`
    // and `native-select` render as their caption.
    const description = descriptionFor(current);
    const marker = markerFor(description);
    return {
      root: {
        tag: description.tag,
        attrs: () => description.attrs ?? {},
        on: () => description.on ?? {},
      },
      marker: {
        tag: marker?.tag ?? "span",
        when: (state) => state.required,
        attrs: () => marker?.attrs ?? {},
      },
    };
  },
});
