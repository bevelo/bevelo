// The Solid adapter for the autocomplete primitive.
//
// The primitive owns the value/text split, the controlled props, the filter, the
// open state, the highlight and every part's attributes; Solid owns every
// element. The markup is the view-based component's, so a stylesheet built
// against `data-slot="autocomplete"` keeps working:
//
//   div[data-part=root] > label? + input[role=combobox] + button[data-part=trigger]?
//                        + button[data-part=clear]? + div[data-part=popup]
//
// What stays here, because the kernel has no element (plan W1-11):
//
// - the field's focus. The primitive bumps `state.focusRequest` when a gesture
//   (clear, the trigger) would have focused the field; this wrapper performs it.
// - closing on `focusout`. Whether the next focused node is still inside the
//   field's box is a DOM question (`Node.contains`), so it is answered here and
//   the primitive is asked to close.
// - the input's value. Solid assigns the `value` property only when the bound
//   expression changes, so a *controlled* query whose host refused a keystroke
//   would keep the refused character on screen. The extra `onInput` below chains
//   after the primitive's own listener and writes the primitive's text back —
//   the same correction the view-based component did in its DOM sync and
//   ./input.tsx documents.
//
// Solid has no adapter container: the root part is the host's own element, as
// every migrated Solid wrapper places it.
//
// @stable — follows semver.

import { Index, createEffect, onCleanup, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { isServer } from "solid-js/web";
import { createElement as createDescription } from "@ui-kit/core";
import type { AutocompleteFilter, Child, Description } from "@ui-kit/core";
import { autocompletePrimitive } from "@ui-kit/core/primitives/autocomplete";
import type {
  PrimitiveAutocompleteApi,
  PrimitiveAutocompleteOptions,
} from "@ui-kit/core/primitives/autocomplete";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, PartOptions } from "./headless";

/** The filter contract, re-exported so a host names its predicate the same way. */
export type { AutocompleteFilter };

/** What `ref` receives: the primitive's api plus the root element. */
export interface AutocompleteHandle {
  readonly api: PrimitiveAutocompleteApi;
  readonly element: HTMLElement;
}

/** The root's part state, as a render function sees it. */
export interface AutocompletePartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly state: "open" | "closed";
  readonly text: string;
  readonly value: string;
  readonly active: string | undefined;
}

export type AutocompleteProps = {
  /** A present value makes the field's value controlled. */
  value?: string;
  /** The value before the host controls it. */
  defaultValue?: string;
  /** A present value makes the field's text controlled. */
  query?: string;
  /** The suggestions, in the order the host wants them. */
  options?: readonly string[];
  /** The field's accessible name. */
  label?: string;
  /** Renders a visible `<label>` for the field. */
  showLabel?: boolean;
  /** Renders the trigger button that opens and closes the suggestions. */
  trigger?: boolean;
  /**
   * Icons for suggestions, keyed by the suggestion's text. A `Child` is the
   * description shape the view-based component took; Solid nodes also render,
   * which is what a host porting JSX expects.
   */
  optionIcons?: Readonly<Record<string, Child>>;
  /** Disables typing, opening and selection. */
  disabled?: boolean;
  /** Shows a loading status instead of suggestions. */
  loading?: boolean;
  /** Reports a committed value. */
  onChange?: (value: string) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (value: string) => void;
  /** Reports every keystroke, including text the host controls. */
  onInput?: (query: string) => void;
  /** Older name for `onInput`; folded by the kernel, one call per gesture. */
  onQueryChange?: (query: string) => void;
  /** Overrides the case-insensitive substring match. */
  filter?: AutocompleteFilter;
  /** Id prefix for the field, popup and listbox. */
  id?: string;
  /** The adapter's stable id seed; `id` wins when both are given. */
  idSeed?: string;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<AutocompletePartState>;
  /** The root element, plus the primitive's api once it exists. */
  ref?: (handle: AutocompleteHandle | null) => void;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The names the wrapper owns: everything else is an element prop. */
const OWNED = [
  "value",
  "defaultValue",
  "query",
  "options",
  "label",
  "showLabel",
  "trigger",
  "optionIcons",
  "disabled",
  "loading",
  "onChange",
  "onValueChange",
  "onInput",
  "onQueryChange",
  "filter",
  "id",
  "idSeed",
  "render",
  "ref",
] as const;

/** Stable empty default: a fresh array on every update would look like a change. */
const NO_OPTIONS: readonly string[] = [];

/** A suggestion's icon: a description list, or already-shaped Solid nodes. */
function iconContent(icon: Child | JSX.Element | undefined): JSX.Element {
  if (icon === undefined || icon === null || typeof icon === "boolean") {
    return null;
  }
  if (typeof icon === "string" || typeof icon === "number") {
    return icon as JSX.Element;
  }
  if (typeof icon === "object" && "tag" in (icon as object)) {
    if (isServer) {
      return null;
    }
    return createDescription(icon as unknown as Description) as unknown as JSX.Element;
  }
  return icon as JSX.Element;
}

/** One suggestion row; the option is an accessor, so a filtered list keeps it live. */
function AutocompleteOptionRow(props: {
  readonly handle: HeadlessHandle<PrimitiveAutocompleteOptions, unknown, unknown>;
  readonly index: number;
  readonly option: () => string;
  readonly icon: () => Child | JSX.Element | undefined;
}): JSX.Element {
  const address: PartOptions = { index: props.index };
  const icon = usePart(props.handle, "option-icon", () => ({
    children: iconContent(props.icon()),
  }), undefined, address);
  const text = usePart(props.handle, "option-label", () => ({
    children: props.option(),
  }), undefined, address);
  return usePart(props.handle, "option", () => ({ children: [icon, text] }), undefined, address);
}

export function Autocomplete(props: AutocompleteProps): JSX.Element {
  const [local, element] = splitProps(props, OWNED);

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const options = () => ({
    ...(local.value === undefined ? {} : { value: local.value }),
    ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
    ...(local.query === undefined ? {} : { query: local.query }),
    options: local.options ?? NO_OPTIONS,
    label: local.label ?? "",
    showLabel: local.showLabel === true,
    trigger: local.trigger === true,
    ...(local.optionIcons === undefined ? {} : { optionIcons: local.optionIcons }),
    disabled: local.disabled === true,
    loading: local.loading === true,
    // Both names go in; the kernel folds the alias and calls it once.
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onValueChange === undefined ? {} : { onValueChange: local.onValueChange }),
    ...(local.onInput === undefined ? {} : { onInput: local.onInput }),
    ...(local.onQueryChange === undefined ? {} : { onQueryChange: local.onQueryChange }),
    ...(local.filter === undefined ? {} : { filter: local.filter }),
    id: local.id ?? "",
    ...(local.idSeed === undefined ? {} : { idSeed: local.idSeed }),
  });

  const handle = usePrimitive(autocompletePrimitive, options);
  const api = handle.api;

  // `api.visible()` reads the kernel's live state, which is not a signal: taking
  // the revision first is what subscribes the calling computation to the
  // instance, so a filter change rebuilds the rows.
  const visible = (): readonly string[] => {
    handle.revision();
    return api.visible();
  };

  let rootNode: HTMLElement | undefined;
  const setRoot = (node: unknown): void => {
    rootNode = node instanceof HTMLElement ? node : undefined;
  };

  createEffect(() => {
    const node = rootNode;
    if (local.ref === undefined) {
      return;
    }
    local.ref(node === undefined ? null : { api, element: node });
  });
  onCleanup(() => {
    local.ref?.(null);
  });

  const label = usePart(handle, "label", () => ({ children: local.label ?? "" }));
  const input = usePart(handle, "input", () => ({}));
  const trigger = usePart(handle, "trigger", () => ({
    children: <span aria-hidden="true">{"\u25be"}</span>,
  }));
  const clear = usePart(handle, "clear", () => ({ children: "\u00d7" }));
  const loading = usePart(handle, "loading", () => ({ children: "Loading" }));
  const empty = usePart(handle, "empty", () => ({ children: "No suggestions" }));
  const listbox = usePart(handle, "listbox", () => ({
    children: (
      // `Index`, not `For`: a suggestion is a string, and two equal strings are
      // one reference to `For`, while the row's position is what the parts are
      // addressed by.
      <Index each={visible()}>
        {(option, index) => (
          <AutocompleteOptionRow
            handle={handle as never}
            index={index}
            option={option}
            icon={() => local.optionIcons?.[option()]}
          />
        )}
      </Index>
    ),
  }));
  const popup = usePart(handle, "popup", () => ({
    children: [loading, empty, listbox],
  }));

  return usePart<AutocompletePartState>(
    handle,
    "root",
    () => ({
      ...element,
      ref: setRoot,
      children: [label, input, trigger, clear, popup],
    }),
    local.render,
  );
}
