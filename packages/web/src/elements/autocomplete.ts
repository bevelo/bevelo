// <bevelo-autocomplete> — strict custom element: a text field that suggests from a
// list of strings as the user types, with loading and empty states in the
// popup. Form-associated: the field's text is submitted under the host's
// `name`.
//
// Beyond the primitive's options, built around its api: `read-only` keeps the
// popup shut, `open`/`default-open` and `bevelo-open-change` control and report
// the popup, `loop` wraps the arrows, `submit-on-select` dispatches
// `bevelo-submit` after a choice, `bevelo-highlight` reports the active
// suggestion, `status` drives loading, the `items`/`emptyItems` properties lay
// suggestions out in groups and separators, `renderOption`, `renderStatus` and
// `renderEmpty` render a row, a status region and the empty part, and `api`
// adds `focus`.
//
// @stable — follows semver.

import { autocompletePrimitive } from "@bevelo/core/primitives/autocomplete";
import { autocompleteItemValues, autocompleteLoopStep, autocompleteSections, matchSegments } from "@bevelo/core";
import type {
  AutocompleteItem,
  MatchSegment,
  PrimitiveAutocompleteApi,
  PrimitiveAutocompleteOptions,
  PrimitiveAutocompleteState,
  PrimitiveFactory,
} from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";
import type { FormAssociation, StrictElementEvents } from "../strict/element";
import type { StrictTreeChild } from "../strict/element";

export type { AutocompleteItem, MatchSegment } from "@bevelo/core";

/** Content a render property returns: a description, a node, or a list of either. */
export type AutocompleteRendered = StrictTreeChild | readonly StrictTreeChild[];

/** What `renderOption` receives. */
export interface AutocompleteOptionState {
  readonly option: string;
  /** The row's index among the visible suggestions. */
  readonly index: number;
  readonly active: boolean;
  /** `option` split around the field's text, so the matched run can be emphasized. */
  readonly segments: readonly MatchSegment[];
}

/** What `renderStatus` and `renderEmpty` receive. */
export interface AutocompleteStatusState {
  readonly loading: boolean;
  /** Visible suggestions. */
  readonly count: number;
  /** The field's text. */
  readonly query: string;
  readonly empty: boolean;
  /** The `status` attribute, or "loading" / "idle" from `loading`. */
  readonly status: string;
}

/** The element's `api`: the primitive's api plus focusing the field. */
export interface AutocompleteApi extends PrimitiveAutocompleteApi {
  focus(): void;
}

/** The element's props: the primitive's options plus what the element adds. */
export type AutocompleteElementOptions = PrimitiveAutocompleteOptions & {
  readOnly?: boolean | undefined;
  status?: string | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  loop?: boolean | undefined;
  submitOnSelect?: boolean | undefined;
  required?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  onSubmit?: ((value: string) => void) | undefined;
  /** Suggestions with separators and labelled groups; wins over `options`. */
  items?: readonly AutocompleteItem[] | undefined;
  /** The suggestions while the field is blank, in `items`' shape. */
  emptyItems?: readonly AutocompleteItem[] | undefined;
  /** Renders a suggestion's content in place of its icon and text. */
  renderOption?: ((option: string, state: AutocompleteOptionState) => AutocompleteRendered) | undefined;
  /** Renders a `div[role=status][data-part=status]` region beside the field. */
  renderStatus?: ((state: AutocompleteStatusState) => AutocompleteRendered) | undefined;
  /** Renders the empty part's content in place of "No suggestions". */
  renderEmpty?: ((state: AutocompleteStatusState) => AutocompleteRendered) | undefined;
};

interface AutocompleteHost extends HTMLElement {
  items?: readonly AutocompleteItem[] | undefined;
  emptyItems?: readonly AutocompleteItem[] | undefined;
  renderOption?: ((option: string, state: AutocompleteOptionState) => AutocompleteRendered) | undefined;
  renderStatus?: ((state: AutocompleteStatusState) => AutocompleteRendered) | undefined;
  renderEmpty?: ((state: AutocompleteStatusState) => AutocompleteRendered) | undefined;
  attributeChangedCallback(): void;
}

type Options = Record<string, unknown>;

/** The suggestions' source: `emptyItems` while the field is blank, otherwise `items`. */
function sourceOf(host: AutocompleteHost | undefined, text: string): readonly AutocompleteItem[] | undefined {
  if (host?.items === undefined) return undefined;
  return text.trim() === "" && host.emptyItems !== undefined ? host.emptyItems : host.items;
}

function statusOf(options: Options): AutocompleteStatusState["status"] {
  return typeof options["status"] === "string" ? options["status"] : options["loading"] === true ? "loading" : "idle";
}

function call(options: Options, name: string, ...args: unknown[]): void {
  const callback = options[name];
  if (typeof callback === "function") (callback as (...values: unknown[]) => void)(...args);
}

/** The form value is the field's text, typed or chosen, as a native input submits. */
const textField: FormAssociation = {
  value: (instance) => (instance.api as PrimitiveAutocompleteApi).text(),
};

export const UiAutocompleteElement = defineStrictElement(
  autocompletePrimitive as unknown as PrimitiveFactory<
    AutocompleteElementOptions,
    PrimitiveAutocompleteState,
    PrimitiveAutocompleteApi
  >,
  {
    tag: "bevelo-autocomplete",
    form: textField,
    bindings: {
      value: "text",
      defaultValue: "text",
      readOnly: "boolean",
      status: "text",
      open: "boolean",
      defaultOpen: "boolean",
      loop: "boolean",
      submitOnSelect: "boolean",
      required: "boolean",
    },
    events: {
      onChange: "bevelo-change",
      onInput: "bevelo-input",
      onOpenChange: "bevelo-open-change",
      onHighlight: "bevelo-highlight",
      onSubmit: "bevelo-submit",
    },
    properties: ["renderOption", "renderStatus", "renderEmpty"],
    mapOptions: (options, host, instance) => {
      const text = instance === undefined ? String(options["value"] ?? options["defaultValue"] ?? "") : (instance.api as PrimitiveAutocompleteApi).text();
      const source = sourceOf(host as AutocompleteHost | undefined, text);
      return {
        ...options,
        ...(source === undefined ? {} : { options: autocompleteItemValues(source) }),
        ...(options["status"] === "loading" ? { loading: true } : {}),
      };
    },
    bind: (host, instance) => {
      const element = host as AutocompleteHost;
      const api = instance.api as PrimitiveAutocompleteApi;
      const options = (): Options => instance.options() as Options;
      let syncing = false;
      const syncOpen = (): void => {
        const wanted = options()["open"];
        if (wanted === undefined || wanted === api.isOpen()) return;
        syncing = true;
        if (wanted === true) api.open();
        else api.close();
        syncing = false;
      };
      if ((options()["open"] ?? options()["defaultOpen"]) === true && options()["readOnly"] !== true) {
        syncing = true;
        api.open();
        syncing = false;
      }

      let lastOpen = api.isOpen();
      let lastActive = api.activeOption();
      let lastBlank = api.text().trim() === "";
      const unsubscribe = instance.subscribeLive(() => {
        if (options()["readOnly"] === true && api.isOpen()) api.close();
        const open = api.isOpen();
        if (open !== lastOpen) {
          lastOpen = open;
          if (!syncing) {
            call(options(), "onOpenChange", open);
            queueMicrotask(syncOpen);
          }
        }
        const active = api.activeOption();
        if (active !== lastActive) {
          lastActive = active;
          if (element.renderOption !== undefined) queueMicrotask(() => (host as unknown as { renderNow(): void }).renderNow());
          call(options(), "onHighlight", active, { index: active === undefined ? -1 : api.visible().indexOf(active) });
        }
        const blank = api.text().trim() === "";
        if (blank !== lastBlank) {
          lastBlank = blank;
          if (element.emptyItems !== undefined) queueMicrotask(() => element.attributeChangedCallback());
        }
      });

      const onChange = (event: Event): void => {
        const value = (event as CustomEvent<unknown>).detail;
        if (options()["submitOnSelect"] === true && typeof value === "string" && value !== "") {
          call(options(), "onSubmit", value);
        }
      };
      host.addEventListener("bevelo-change", onChange);

      // Captured on the host and stopped there, so a key handled here never
      // reaches the primitive's own handler on the root.
      const onKeydown = (event: KeyboardEvent): void => {
        if (event.defaultPrevented) return;
        if (options()["readOnly"] === true && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (options()["loop"] !== true || !api.isOpen()) return;
        const step = autocompleteLoopStep(event.key, api.visible(), api.activeOption());
        if (step === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        api.move(step);
      };
      host.addEventListener("keydown", onKeydown, true);

      const controller: AutocompleteApi = {
        ...api,
        focus: () => host.querySelector<HTMLInputElement>('[data-part="input"]')?.focus(),
      };
      Object.defineProperty(host, "api", { configurable: true, get: () => controller });
      return () => {
        unsubscribe();
        host.removeEventListener("bevelo-change", onChange);
        host.removeEventListener("keydown", onKeydown, true);
        delete (host as { api?: unknown }).api;
      };
    },
    compose: ({ part, instance, options, host }) => {
      const element = host as AutocompleteHost | undefined;
      const api = instance.api as PrimitiveAutocompleteApi;
      const readOnly = options.readOnly === true;
      const icons = options.optionIcons as Record<string, unknown> | undefined;
      const visible = api.visible();
      const text = api.text();
      const status: AutocompleteStatusState = {
        loading: options.loading === true || options.status === "loading",
        count: visible.length,
        query: text,
        empty: visible.length === 0,
        status: statusOf(options),
      };
      const renderOption = element?.renderOption;
      const row = (option: string, index: number): StrictTreeChild => {
        const active = (instance.part("option", { index })?.state as { active?: boolean } | undefined)?.active === true;
        const content =
          renderOption === undefined
            ? [
                part("option-icon", asChildren(icons?.[option]), {}, { index }),
                part("option-label", [option], {}, { index }),
              ]
            : asChildren(renderOption(option, { option, index, active, segments: matchSegments(option, text) }));
        return part("option", content, { key: option }, { index });
      };
      const source = sourceOf(element, text);
      let rows: StrictTreeChild[];
      if (source === undefined) {
        rows = visible.map(row);
      } else {
        const groupId = api.listboxId() + "-group-";
        rows = autocompleteSections(source, visible).map((section, index): StrictTreeChild => {
          if (section.kind === "row") return row(section.row.option, section.row.index);
          if (section.kind === "separator") {
            return { tag: "div", key: `separator:${index}`, attrs: { role: "separator", "data-part": "separator" }, children: [] };
          }
          return {
            tag: "div",
            key: `group:${index}`,
            attrs: { role: "group", "data-part": "group", "aria-labelledby": groupId + index },
            children: [
              { tag: "div", attrs: { id: groupId + index, "data-part": "label", "data-scope": "group" }, children: [section.label] },
              ...section.rows.map((entry) => row(entry.option, entry.index)),
            ],
          };
        });
      }
      const label = typeof options.label === "string" ? options.label : "";
      const renderStatus = element?.renderStatus;
      const statusRegion =
        renderStatus === undefined
          ? null
          : ({
              tag: "div",
              key: "status",
              attrs: { role: "status", "data-part": "status" },
              children: asChildren(renderStatus(status)),
            });
      const renderEmpty = element?.renderEmpty;
      return [
        part("root", [
          part("label", [label]),
          part("input", [], { ...(readOnly ? { readonly: true as const } : {}) }),
          part("trigger", [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["▾"] }]),
          readOnly ? null : part("clear", ["×"]),
          statusRegion,
          part("popup", [
            part("loading", ["Loading"]),
            part("empty", renderEmpty === undefined ? ["No suggestions"] : asChildren(renderEmpty(status))),
            part("listbox", rows),
          ]),
        ]),
      ];
    },
  },
);

// `items` and `emptyItems` reach the primitive as its `options`, so assigning
// one re-reads the options.
for (const name of ["items", "emptyItems"] as const) {
  const values = new WeakMap<object, unknown>();
  Object.defineProperty(UiAutocompleteElement.prototype, name, {
    configurable: true,
    get(this: object): unknown {
      return values.get(this);
    },
    set(this: AutocompleteHost, value: unknown): void {
      values.set(this, value);
      this.attributeChangedCallback();
    },
  });
}

/** The element's events by name, with each `detail` typed. */
export type AutocompleteElementEventMap = StrictElementEvents<typeof UiAutocompleteElement>;

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-autocomplete": InstanceType<typeof UiAutocompleteElement>;
  }
}
