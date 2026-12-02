// The Solid adapter for the autocomplete primitive.
//
// The primitive owns the value/text split, the controlled props, the filter, the
// open state, the highlight and every part's attributes; Solid owns every
// element. The markup, which a stylesheet selects through
// `data-slot="autocomplete"`:
//
//   div[data-part=root] > label? + input[role=combobox] + button[data-part=trigger]?
//                        + button[data-part=clear]? + div[data-part=status]?
//                        + div[data-part=popup]
//
// What stays here, because the kernel has no element:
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
//   the same correction ./input.tsx documents.
//
// What the primitive has no option for, built around its api: `readOnly` closes
// the popup in the same notification that opened it and swallows the arrows,
// `open`/`defaultOpen`/`onOpenChange` report and restore the popup, `loop` wraps
// the arrows, `items` lays suggestions out in groups and separators
// (`emptyItems` while the field is blank), `status` drives loading,
// `submitOnSelect` calls `onSubmit` after a choice, `onHighlight` reports the
// active suggestion, `item` renders a row from its match segments, and
// `controller` (from `createAutocompleteController()`) reaches the api plus
// `focus`.
//
// Solid has no adapter container: the root part is the host's own element.
//
// @stable — follows semver.

import { For, Index, Show, createEffect, createSignal, on, onCleanup, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import {
  autocompleteItemValues,
  autocompleteLoopStep,
  autocompleteSections,
  matchSegments,
} from "@bevelo/core";
import type { AutocompleteFilter, AutocompleteItem, Child, MatchSegment } from "@bevelo/core";
import { autocompletePrimitive } from "@bevelo/core/primitives/autocomplete";
import { renderDescriptionChildren } from "./description-content";
import type {
  PrimitiveAutocompleteApi,
  PrimitiveAutocompleteOptions,
} from "@bevelo/core/primitives/autocomplete";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, PartOptions } from "./headless";

/** The filter contract, re-exported so a host names its predicate the same way. */
export type { AutocompleteFilter, AutocompleteItem, MatchSegment };

/** The primitive's api plus focusing the field. */
export interface AutocompleteApi extends PrimitiveAutocompleteApi {
  /** Focuses the input. */
  focus(): void;
}

/** What `ref` receives: the api plus the root element. */
export interface AutocompleteHandle {
  readonly api: AutocompleteApi;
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

/** One suggestion row's state, as `item` receives it. Its fields track. */
export interface AutocompleteItemState {
  readonly option: string;
  /** The row's index among the visible suggestions. */
  readonly index: number;
  readonly active: boolean;
  /** `option` split around the field's text, so the matched run can be emphasized. */
  readonly segments: readonly MatchSegment[];
}

/** The suggestions' state, as `statusText` and `emptyText` receive it. Its fields track. */
export interface AutocompleteStatusState {
  /** Whether `status` is "loading" or `loading` is set. */
  readonly loading: boolean;
  /** How many suggestions are visible. */
  readonly count: number;
  /** The field's text. */
  readonly query: string;
  readonly empty: boolean;
  /** The `status` prop, or "loading" / "idle" from `loading`. */
  readonly status: string;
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
  /** Suggestions with separators and labelled groups; wins over `options`. */
  items?: readonly AutocompleteItem[];
  /** The suggestions while the field is blank, in `items`' shape. */
  emptyItems?: readonly AutocompleteItem[];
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
  /** The field shows its value but the popup never opens, clears or commits. */
  readOnly?: boolean;
  /** Shows a loading status instead of suggestions. */
  loading?: boolean;
  /** Where the suggestions stand ("idle", "loading", "ready", "error" or the host's own word); "loading" sets `loading`. */
  status?: string;
  /** Whether the popup is open. A present value is restored after a gesture changes it. */
  open?: boolean;
  /** Opens the popup on mount. */
  defaultOpen?: boolean;
  /** Reports every open and close. */
  onOpenChange?: (open: boolean) => void;
  /** ArrowDown on the last suggestion goes to the first, ArrowUp on the first to the last. */
  loop?: boolean;
  /** Calls `onSubmit` after a suggestion is chosen. */
  submitOnSelect?: boolean;
  /** Receives the chosen suggestion when `submitOnSelect` is set. */
  onSubmit?: (value: string) => void;
  /** Reports a committed value. */
  onChange?: (value: string) => void;
  /** Reports every keystroke, including text the host controls. */
  onInput?: (query: string) => void;
  /** Reports the highlighted suggestion and its index among the visible ones. */
  onHighlight?: (value: string | undefined, details: { readonly index: number }) => void;
  /** Overrides the case-insensitive substring match. */
  filter?: AutocompleteFilter;
  /** The input's form field name. */
  name?: string;
  /** Id of a form elsewhere on the page that the input belongs to. */
  form?: string;
  required?: boolean;
  /** Renders a suggestion's content in place of its icon and text. */
  item?: (state: AutocompleteItemState) => JSX.Element;
  /** Rendered in a `div[role=status][data-part=status]` region beside the field. */
  statusText?: (state: AutocompleteStatusState) => JSX.Element;
  /** Shown while loading. Defaults to "Loading". */
  loadingText?: JSX.Element;
  /** Shown when no suggestion matches. Defaults to "No suggestions". */
  emptyText?: JSX.Element | ((state: AutocompleteStatusState) => JSX.Element);
  /** Receives the api while mounted; create one with `createAutocompleteController()`. */
  controller?: Controller<AutocompleteApi>;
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
  /** The root element, plus the api once it exists. */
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
  "items",
  "emptyItems",
  "label",
  "showLabel",
  "trigger",
  "optionIcons",
  "disabled",
  "readOnly",
  "loading",
  "status",
  "open",
  "defaultOpen",
  "onOpenChange",
  "loop",
  "submitOnSelect",
  "onSubmit",
  "onChange",
  "onInput",
  "onHighlight",
  "filter",
  "name",
  "form",
  "required",
  "item",
  "statusText",
  "loadingText",
  "emptyText",
  "controller",
  "id",
  "idSeed",
  "render",
  "ref",
] as const;

/** Stable empty default: a fresh array on every update would look like a change. */
const NO_OPTIONS: readonly string[] = [];

type Handle = HeadlessHandle<PrimitiveAutocompleteOptions, unknown, unknown>;

/** A suggestion's icon: a description list, or already-shaped Solid nodes. */
function iconContent(icon: Child | JSX.Element | undefined): JSX.Element {
  if (icon === undefined || icon === null || typeof icon === "boolean") {
    return null;
  }
  return renderDescriptionChildren(icon);
}

/** One suggestion row; the option is an accessor, so a filtered list keeps it live. */
function AutocompleteOptionRow(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly option: () => string;
  readonly icon: () => Child | JSX.Element | undefined;
  readonly item: ((state: AutocompleteItemState) => JSX.Element) | undefined;
  readonly active: () => string | undefined;
  readonly text: () => string;
}): JSX.Element {
  const address: PartOptions = { index: props.index };
  const render = props.item;
  if (render !== undefined) {
    const state: AutocompleteItemState = {
      get option() {
        return props.option();
      },
      get index() {
        return props.index;
      },
      get active() {
        return props.active() === props.option();
      },
      get segments() {
        return matchSegments(props.option(), props.text());
      },
    };
    return usePart(props.handle, "option", () => ({ children: render(state) }), undefined, address);
  }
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

  // The field's text as a signal, written from the live subscription below: the
  // options accessor reads it to pick `emptyItems`, and must not read the
  // instance's revision, which its own update bumps.
  const [fieldText, setFieldText] = createSignal(
    local.query ?? local.value ?? local.defaultValue ?? "",
  );
  const source = (): readonly AutocompleteItem[] | undefined => {
    if (local.items === undefined) return undefined;
    return fieldText().trim() === "" && local.emptyItems !== undefined ? local.emptyItems : local.items;
  };

  const submit = (value: string): void => {
    local.onChange?.(value);
    if (local.submitOnSelect === true && value !== "") local.onSubmit?.(value);
  };

  // A function, not an object: the adapter reads it inside its update effect, so
  // every prop read here is tracked and a changed option reaches the primitive.
  const options = () => {
    const items = source();
    return {
      ...(local.value === undefined ? {} : { value: local.value }),
      ...(local.defaultValue === undefined ? {} : { defaultValue: local.defaultValue }),
      ...(local.query === undefined ? {} : { query: local.query }),
      options: items === undefined ? (local.options ?? NO_OPTIONS) : autocompleteItemValues(items),
      label: local.label ?? "",
      showLabel: local.showLabel === true,
      trigger: local.trigger === true,
      ...(local.optionIcons === undefined ? {} : { optionIcons: local.optionIcons }),
      disabled: local.disabled === true,
      loading: local.status === "loading" || local.loading === true,
      ...(local.onChange === undefined && local.submitOnSelect !== true ? {} : { onChange: submit }),
      ...(local.onInput === undefined ? {} : { onInput: local.onInput }),
      ...(local.filter === undefined ? {} : { filter: local.filter }),
      id: local.id ?? "",
      ...(local.idSeed === undefined ? {} : { idSeed: local.idSeed }),
    };
  };

  const handle = usePrimitive(autocompletePrimitive, options);
  const api = handle.api;

  // `api.visible()` reads the kernel's live state, which is not a signal: taking
  // the revision first is what subscribes the calling computation to the
  // instance, so a filter change rebuilds the rows.
  const visible = (): readonly string[] => {
    handle.revision();
    return api.visible();
  };
  const text = (): string => {
    handle.revision();
    return api.text();
  };

  // A controlled `open` is brought back after a gesture changed it; `syncing`
  // keeps that correction from being reported as a change of its own.
  let syncing = false;
  const syncOpen = (): void => {
    const wanted = local.open;
    if (wanted === undefined || wanted === api.isOpen()) return;
    syncing = true;
    try {
      if (wanted) api.open();
      else api.close();
    } finally {
      syncing = false;
    }
  };
  if ((local.open ?? local.defaultOpen) === true && local.readOnly !== true) {
    syncing = true;
    api.open();
    syncing = false;
  }
  createEffect(on(() => local.open, syncOpen, { defer: true }));

  // The highlight is live-only state, so it is followed through `subscribeLive`.
  const [active, setActive] = createSignal(api.activeOption());
  let lastOpen = api.isOpen();
  onCleanup(
    handle.instance.subscribeLive(() => {
      if (local.readOnly === true && api.isOpen()) {
        api.close();
      }
      setFieldText(api.text());
      const open = api.isOpen();
      if (open !== lastOpen) {
        lastOpen = open;
        if (!syncing) {
          local.onOpenChange?.(open);
          if (local.open !== undefined) queueMicrotask(syncOpen);
        }
      }
      const current = api.activeOption();
      if (current !== active()) {
        setActive(() => current);
        local.onHighlight?.(current, {
          index: current === undefined ? -1 : api.visible().indexOf(current),
        });
      }
    }),
  );

  let rootNode: HTMLElement | undefined;
  let inputNode: HTMLInputElement | undefined;
  const setRoot = (node: unknown): void => {
    rootNode = node instanceof HTMLElement ? node : undefined;
  };

  const controller: AutocompleteApi = { ...api, focus: () => inputNode?.focus() };
  useControllerAttach(local.controller, controller);

  createEffect(() => {
    const node = rootNode;
    if (local.ref === undefined) {
      return;
    }
    local.ref(node === undefined ? null : { api: controller, element: node });
  });
  onCleanup(() => {
    local.ref?.(null);
  });

  // Runs on the input, before the root's handler the primitive owns, and stops
  // the keys it answers from reaching it: a read-only field's arrows would
  // highlight a row behind the shut popup, and a looping arrow replaces the
  // primitive's step.
  const onFieldKeydown = (event: KeyboardEvent): void => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (local.readOnly === true) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (local.loop !== true || !api.isOpen()) return;
    const step = autocompleteLoopStep(event.key, api.visible(), api.activeOption());
    if (step === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    api.move(step);
  };
  const setInput = (node: unknown): void => {
    inputNode?.removeEventListener("keydown", onFieldKeydown);
    inputNode = node instanceof HTMLInputElement ? node : undefined;
    inputNode?.addEventListener("keydown", onFieldKeydown);
  };
  onCleanup(() => inputNode?.removeEventListener("keydown", onFieldKeydown));

  const statusState: AutocompleteStatusState = {
    get loading() {
      return local.status === "loading" || local.loading === true;
    },
    get count() {
      return visible().length;
    },
    get query() {
      return text();
    },
    get empty() {
      return visible().length === 0;
    },
    get status() {
      return local.status ?? (local.loading === true ? "loading" : "idle");
    },
  };

  const label = usePart(handle, "label", () => ({ children: local.label ?? "" }));
  const input = usePart(handle, "input", () => ({
    ref: setInput,
    readOnly: local.readOnly === true ? true : undefined,
    name: local.name,
    form: local.form,
    required: local.required === true ? true : undefined,
  }));
  const trigger = usePart(handle, "trigger", () => ({
    children: <span aria-hidden="true">{"▾"}</span>,
  }));
  const clear = usePart(handle, "clear", () => ({ children: "×" }));
  const statusText = local.statusText;
  const statusRegion =
    statusText === undefined ? null : (
      <div role="status" data-part="status">
        {statusText(statusState)}
      </div>
    );
  const loading = usePart(handle, "loading", () => ({ children: local.loadingText ?? "Loading" }));
  const emptyText = local.emptyText;
  const empty = usePart(handle, "empty", () => ({
    children:
      typeof emptyText === "function"
        ? (emptyText as (state: AutocompleteStatusState) => JSX.Element)(statusState)
        : (emptyText ?? "No suggestions"),
  }));

  const row = (option: () => string, index: number): JSX.Element => (
    <AutocompleteOptionRow
      handle={handle as never}
      index={index}
      option={option}
      icon={() => local.optionIcons?.[option()]}
      item={local.item}
      active={active}
      text={text}
    />
  );
  const sections = () => {
    const items = source();
    return items === undefined ? undefined : autocompleteSections(items, visible());
  };
  const listbox = usePart(handle, "listbox", () => ({
    children: (
      <Show
        when={sections()}
        fallback={
          // `Index`, not `For`: a suggestion is a string, and two equal strings
          // are one reference to `For`, while the row's position is what the
          // parts are addressed by.
          <Index each={visible()}>{(option, index) => row(option, index)}</Index>
        }
      >
        {(laidOut) => (
          <For each={laidOut()}>
            {(section, position) => {
              if (section.kind === "row") return row(() => section.row.option, section.row.index);
              if (section.kind === "separator") return <div role="separator" data-part="separator" />;
              const id = `${api.listboxId()}-group-${position()}`;
              return (
                <div role="group" data-part="group" aria-labelledby={id}>
                  <div id={id} data-part="label" data-scope="group">
                    {section.label}
                  </div>
                  <For each={section.rows}>{(entry) => row(() => entry.option, entry.index)}</For>
                </div>
              );
            }}
          </For>
        )}
      </Show>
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
      children: [
        label,
        input,
        trigger,
        <Show when={local.readOnly !== true}>{clear}</Show>,
        statusRegion,
        popup,
      ],
    }),
    local.render,
  );
}

/** A controller for an `Autocomplete`: its api, once the field is mounted. */
export function createAutocompleteController(): Controller<AutocompleteApi> {
  return createController<AutocompleteApi>();
}
