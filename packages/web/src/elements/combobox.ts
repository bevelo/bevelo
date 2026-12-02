// <bevelo-combobox> — strict custom element: the label, input, trigger and clear
// button in the host, the option list portalled to the layer root. The
// primitive owns filtering, the committed value and the typed text; core's
// slot bindings own positioning and dismissal. Form-associated: the committed
// value is submitted under the host's `name`.
//
// <bevelo-combobox-root> is the composed form: the host writes its own markup
// (an input, rows, chips, a select-all row) marked with `data-part`, and the
// element wires it with core's composed combobox behavior: multiple selection
// with `max-selected`, `allow-custom-value`, `read-only`, `loop`, the
// highlight report and an `api` with focus and value helpers.
//
// @stable — follows semver.

import { comboboxPrimitive } from "@bevelo/core/primitives/combobox";
import { comboboxMatchSegments, comboboxValueText, createComboboxCompound, createDetails } from "@bevelo/core";
import type {
  ChangeDetails,
  Child,
  ComboboxCompound,
  ComboboxCompoundApi,
  ComboboxFilterSpec,
  ComboboxReport,
  ComboboxRowRegistration,
  IndexedOption,
  ListboxOption,
  OptionSection,
  PrimitiveComboboxApi,
} from "@bevelo/core";
import { elementBase, registerElement, reportEvent } from "../runtime/index";
import { asChildren, defineStrictElement, portalled } from "../strict/element";
import type { StrictElementContext } from "../strict/element";
import { formField } from "../strict/form-value";

const PANEL_STYLE = "position: fixed; left: 0; top: 0;";

/** One option row: icon, label and the selected tick. */
function optionRow(part: StrictElementContext["part"], entry: IndexedOption): Child {
  const item = { index: entry.index, scope: "item" };
  return part(
    "option",
    [
      part("icon", asChildren(entry.option.icon), {}, item),
      part("label", [entry.option.label], {}, item),
      part("indicator", ["✓"], {}, item),
    ],
    { key: entry.option.value },
    { index: entry.index },
  );
}

/** The option rows of every section, a grouped section under its group label. */
function sectionRows(part: StrictElementContext["part"], sections: readonly OptionSection[]): Child[] {
  const rows: Child[] = [];
  sections.forEach((section, index) => {
    if (section.group === undefined) {
      for (const entry of section.options) rows.push(optionRow(part, entry));
      return;
    }
    const label = part("label", [section.group], {}, { index, scope: "group" });
    rows.push(part("group", [label, ...section.options.map((entry) => optionRow(part, entry))], { key: `section:${index}` }, { index }));
  });
  return rows;
}

export const UiComboboxElement = defineStrictElement(comboboxPrimitive, {
  tag: "bevelo-combobox",
  form: formField("value"),
  bindings: { value: "text", defaultValue: "text" },
  events: {
    onCreate: "bevelo-create",
    onChange: "bevelo-change",
    onInput: "bevelo-input",
    onOpenChange: "bevelo-open-change",
  },
  properties: ["container"],
  compose: ({ part, instance, options }) => {
    const api = instance.api as { sections(): readonly OptionSection[]; createText(): string };
    const value = (instance.get() as { value?: string }).value;
    const list = (options.options ?? []) as readonly ListboxOption[];
    const selected = value === undefined ? undefined : list.find((option) => option.value === value);
    const label = typeof options.label === "string" ? options.label : "";
    const status = typeof options.status === "string" ? [options.status] : [];
    const listbox = part("list", [...sectionRows(part, api.sections()), part("create", [`Create “${api.createText()}”`])]);
    const content = part("content", [listbox, part("empty", ["No results"]), part("status", status)], { style: PANEL_STYLE });
    return [
      part("root", [
        part("icon", asChildren(selected?.icon), {}, { scope: "value" }),
        part("label", [label]),
        part("input"),
        part("trigger", [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["▾"] }]),
        part("clear", ["×"]),
      ]),
      portalled(content),
    ];
  },
});

/** The data-path api: the primitive's, plus focus, value and query helpers. */
export type ComboboxElementApi = PrimitiveComboboxApi & {
  focus(): void;
  setValue(value: string | null): void;
  getValue(): string | undefined;
  setQuery(query: string): void;
};

Object.defineProperty(UiComboboxElement.prototype, "api", {
  configurable: true,
  get(this: HTMLElement & { instance: { api: PrimitiveComboboxApi } | undefined }): ComboboxElementApi {
    const inner = this.instance;
    if (inner === undefined) throw new Error("bevelo-combobox is not connected");
    const api = inner.api;
    return {
      ...api,
      focus: () => this.querySelector<HTMLInputElement>('[data-part="input"]')?.focus(),
      setValue: (next) => (next === null ? api.clear() : api.choose(next)),
      getValue: () => api.value(),
      setQuery: (query) => api.typeText(query),
    };
  },
});

/** `bevelo-change` detail on the composed root: the value (a list when `multiple`) and why. */
export type ComboboxRootChangeDetail = [value: string | string[] | undefined, details: ChangeDetails<string>];

/** Events `<bevelo-combobox-root>` dispatches. */
export interface ComboboxRootEventMap {
  "bevelo-change": CustomEvent<ComboboxRootChangeDetail>;
  "bevelo-open-change": CustomEvent<[open: boolean, details: ChangeDetails<string>]>;
  "bevelo-input": CustomEvent<string>;
  "bevelo-highlight": CustomEvent<[value: string | undefined, details: { readonly index: number }]>;
  "bevelo-create": CustomEvent<string>;
}

let rootSeed = 0;

const parse = (text: string | null): string[] | undefined =>
  text === null ? undefined : text.split(",").map((value) => value.trim()).filter((value) => value !== "");

/** The selector for a part that belongs to this root, not to a nested one. */
function own(root: HTMLElement, part: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(`[data-part="${part}"]`)].filter(
    (element) => element.closest("bevelo-combobox-root") === root,
  );
}

/**
 * The composed combobox element. Attributes: `multiple`, `max-selected`,
 * `allow-custom-value`, `read-only`, `disabled`, `loop` (`loop="false"` stops
 * the wrap), `default-value` (comma-separated), `default-query`,
 * `default-open`, `filter` (`contains`, `startsWith`, `fuzzy` or `false`),
 * `label`, `status`, `highlight-matches` and `name` (form submission).
 * Properties: `value`, `open` and `inputValue` control those fields;
 * `itemToLabel`, `filterFn` and `onCreate` take functions.
 */
export class UiComboboxRootElement extends elementBase() {
  static readonly tag = "bevelo-combobox-root";
  static readonly formAssociated = true;
  static get observedAttributes(): readonly string[] {
    return ["multiple", "max-selected", "allow-custom-value", "read-only", "disabled", "loop", "filter", "label", "status"];
  }

  value: string | readonly string[] | null | undefined = undefined;
  open: boolean | undefined = undefined;
  inputValue: string | undefined = undefined;
  itemToLabel: ((value: string) => string) | undefined = undefined;
  filterFn: ((option: ListboxOption, query: string) => boolean) | undefined = undefined;
  onCreate: ((query: string) => unknown) | undefined = undefined;

  private compound: ComboboxCompound | undefined;
  private readonly rows = new Map<HTMLElement, ComboboxRowRegistration>();
  private readonly cleanups: (() => void)[] = [];
  private readonly internals: ElementInternals | undefined;
  private pending = false;

  constructor() {
    super();
    this.internals = typeof this.attachInternals === "function" ? this.attachInternals() : undefined;
  }

  /** The imperative surface: open, choose, set and read the value, set the query, focus. */
  get api(): ComboboxCompoundApi {
    if (this.compound === undefined) throw new Error("bevelo-combobox-root is not connected");
    return this.compound.api(() => own(this, "input")[0]?.focus());
  }

  private flag(name: string): boolean {
    return this.hasAttribute(name) && this.getAttribute(name) !== "false";
  }

  connectedCallback(): void {
    if (this.compound !== undefined) return;
    const multiple = this.flag("multiple");
    const defaults = parse(this.getAttribute("default-value"));
    const compound = createComboboxCompound({
      id: `bevelo-combobox-root-${++rootSeed}`,
      init: {
        defaultValue: multiple ? defaults : defaults?.[0],
        defaultOpen: this.flag("default-open"),
        defaultQuery: this.getAttribute("default-query") ?? undefined,
        multiple,
        itemToLabel: this.itemToLabel,
      },
      read: () => {
        const max = Number(this.getAttribute("max-selected"));
        const filter = this.getAttribute("filter");
        return {
          value: this.value,
          open: this.open,
          inputValue: this.inputValue,
          multiple: this.flag("multiple"),
          maxSelected: this.hasAttribute("max-selected") && Number.isFinite(max) ? max : undefined,
          allowCustomValue: this.flag("allow-custom-value"),
          disabled: this.flag("disabled"),
          readOnly: this.flag("read-only"),
          loop: this.getAttribute("loop") !== "false",
          ...(this.itemToLabel === undefined ? {} : { itemToLabel: this.itemToLabel }),
          filter: (this.filterFn ?? (filter === "false" ? false : (filter ?? undefined))) as ComboboxFilterSpec | undefined,
        };
      },
      onReport: (report) => this.report(report),
    });
    this.compound = compound;
    this.cleanups.push(compound.subscribe(() => this.sync()));

    const onKey = (event: KeyboardEvent): void => {
      if (compound.key(event.key)) event.preventDefault();
    };
    const onInput = (event: Event): void => {
      const input = event.target as HTMLElement;
      if (input.getAttribute("data-part") !== "input" || !(input instanceof HTMLInputElement)) return;
      compound.dispatch({ type: "type", text: input.value });
      this.sync();
    };
    const onClick = (event: MouseEvent): void => this.press(event);
    const onPointer = (event: PointerEvent): void => {
      const row = (event.target as Element).closest<HTMLElement>('[data-part="option"][data-value]');
      if (row === null || !this.rows.has(row) || row.hasAttribute("aria-disabled")) return;
      const value = row.dataset.value ?? "";
      compound.dispatch({ type: "highlight", value, index: compound.visible().findIndex((entry) => entry.value === value) });
    };
    const onMouseDown = (event: MouseEvent): void => {
      if ((event.target as Element).closest('[data-part="option"], [data-part="select-all"], [data-part="create"]')) {
        event.preventDefault();
      }
    };
    this.addEventListener("keydown", onKey);
    this.addEventListener("input", onInput);
    this.addEventListener("click", onClick);
    this.addEventListener("pointermove", onPointer);
    this.addEventListener("mousedown", onMouseDown);
    this.cleanups.push(() => {
      this.removeEventListener("keydown", onKey);
      this.removeEventListener("input", onInput);
      this.removeEventListener("click", onClick);
      this.removeEventListener("pointermove", onPointer);
      this.removeEventListener("mousedown", onMouseDown);
    });
    const observer = new MutationObserver(() => {
      this.scan();
      this.sync();
    });
    observer.observe(this, { childList: true, subtree: true });
    this.cleanups.push(() => observer.disconnect());
    this.scan();
    this.sync();
  }

  disconnectedCallback(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    for (const registration of this.rows.values()) registration.dispose();
    this.rows.clear();
    this.compound = undefined;
  }

  attributeChangedCallback(): void {
    this.sync();
  }

  private report(report: ComboboxReport): void {
    const details = (reason: string) => createDetails({ reason, source: "programmatic" });
    switch (report.kind) {
      case "value": {
        const value = this.flag("multiple") ? [...report.values] : report.values[0];
        if (this.value !== undefined) this.value = value ?? null;
        reportEvent(this, "bevelo-change", [value, details(report.reason)]);
        break;
      }
      case "open":
        if (this.open !== undefined) this.open = report.open;
        reportEvent(this, "bevelo-open-change", [report.open, details(report.reason)]);
        break;
      case "query":
        if (this.inputValue !== undefined) this.inputValue = report.query;
        reportEvent(this, "bevelo-input", [report.query]);
        break;
      case "highlight":
        reportEvent(this, "bevelo-highlight", [report.value, { index: report.index }]);
        break;
    }
  }

  /** Registers rows that appeared and drops rows that left. */
  private scan(): void {
    const compound = this.compound;
    if (compound === undefined) return;
    const present = new Set(own(this, "option").filter((row) => row.dataset.value !== undefined));
    for (const [row, registration] of this.rows) {
      if (!present.has(row)) {
        registration.dispose();
        this.rows.delete(row);
      }
    }
    for (const row of present) {
      if (this.rows.has(row)) continue;
      const label = row.getAttribute("data-label") ?? (row.querySelector('[data-part="label"]') ?? row).textContent?.trim() ?? "";
      const keywords = parse(row.getAttribute("data-keywords"));
      this.rows.set(
        row,
        compound.register(
          {
            value: row.dataset.value ?? "",
            label: label || (row.dataset.value ?? ""),
            ...(keywords === undefined ? {} : { keywords }),
            ...(row.hasAttribute("data-disabled") || row.getAttribute("aria-disabled") === "true" ? { disabled: true } : {}),
          },
          () => (row.isConnected ? row : null),
        ),
      );
      row.dataset.label ??= label;
      if (row.hasAttribute("data-disabled")) row.dataset.hostDisabled = "";
    }
  }

  private press(event: MouseEvent): void {
    const compound = this.compound;
    if (compound === undefined) return;
    const target = event.target as Element;
    const part = target.closest<HTMLElement>("[data-part]");
    switch (part?.getAttribute("data-part")) {
      case "trigger":
        compound.dispatch({ type: "open", open: !compound.isOpen(), reason: "imperative" });
        return;
      case "clear":
        compound.dispatch({ type: "clear" });
        return;
      case "chip-remove": {
        const value = part.closest<HTMLElement>('[data-part="chip"]')?.dataset.value;
        if (value !== undefined) compound.dispatch({ type: "remove", value });
        return;
      }
      case "select-all":
        compound.selectAll();
        return;
      case "create":
        this.create();
        return;
      default:
        break;
    }
    const row = target.closest<HTMLElement>('[data-part="option"][data-value]');
    if (row !== null && this.rows.has(row) && row.getAttribute("aria-disabled") !== "true") {
      compound.dispatch({ type: "toggle", value: row.dataset.value ?? "" });
    }
  }

  private create(): void {
    const query = this.compound?.query().trim() ?? "";
    reportEvent(this, "bevelo-create", [query]);
    const result = this.onCreate?.(query);
    if (result !== null && typeof result === "object" && typeof (result as Promise<unknown>).then === "function") {
      this.pending = true;
      this.sync();
      const settle = (): void => {
        this.pending = false;
        this.sync();
      };
      (result as Promise<unknown>).then(settle, settle);
    }
  }

  /** Writes the shared object's state onto the host's markup. */
  private sync(): void {
    const compound = this.compound;
    if (compound === undefined) return;
    const open = compound.isOpen();
    const query = compound.query();
    const values = compound.values();
    const labels = compound.labels();
    const count = compound.matchingCount();
    const fill = (element: HTMLElement, fallback: string, vars: Record<string, string>): void => {
      const template = element.getAttribute("data-text") ?? fallback;
      if (template === "") return;
      element.textContent = template.replace(/\{(\w+)\}/gu, (_whole, name: string) => vars[name] ?? "");
    };

    this.toggleAttribute("data-disabled", compound.disabled());
    this.toggleAttribute("data-readonly", compound.readOnly());
    const label = this.getAttribute("label");
    if (label !== null) this.setAttribute("aria-label", label);
    for (const input of own(this, "input")) {
      input.id = compound.inputId;
      input.setAttribute("role", "combobox");
      input.setAttribute("aria-autocomplete", "list");
      input.setAttribute("aria-controls", compound.listId);
      input.setAttribute("aria-expanded", String(open));
      const active = compound.activeId();
      if (active === undefined) input.removeAttribute("aria-activedescendant");
      else input.setAttribute("aria-activedescendant", active);
      if (input instanceof HTMLInputElement) {
        if (input.value !== query) input.value = query;
        input.readOnly = compound.readOnly();
        input.disabled = compound.disabled();
      }
    }
    for (const element of own(this, "label")) {
      if (element instanceof HTMLLabelElement) element.htmlFor = compound.inputId;
    }
    for (const trigger of own(this, "trigger")) {
      trigger.setAttribute("aria-controls", compound.listId);
      trigger.setAttribute("aria-expanded", String(open));
      trigger.tabIndex = -1;
    }
    for (const clear of own(this, "clear")) clear.toggleAttribute("disabled", compound.disabled() || compound.readOnly());
    for (const content of own(this, "content")) {
      content.hidden = !open;
      content.toggleAttribute("data-open", open);
    }
    for (const list of own(this, "list")) {
      list.id = compound.listId;
      list.setAttribute("role", "listbox");
      if (compound.multiple()) list.setAttribute("aria-multiselectable", "true");
      else list.removeAttribute("aria-multiselectable");
    }
    for (const [row, registration] of this.rows) {
      const value = row.dataset.value ?? "";
      const entry = { value, label: row.dataset.label ?? value };
      const state = compound.itemState(value, row.hasAttribute("data-host-disabled"));
      row.id = registration.id;
      row.setAttribute("role", "option");
      row.hidden = query !== "" && !compound.matches(entry);
      row.setAttribute("aria-selected", String(state.selected));
      row.toggleAttribute("data-selected", state.selected);
      row.toggleAttribute("data-highlighted", state.highlighted);
      if (state.disabled) row.setAttribute("aria-disabled", "true");
      else row.removeAttribute("aria-disabled");
      for (const indicator of row.querySelectorAll<HTMLElement>('[data-part="indicator"]')) indicator.hidden = !state.selected;
      if (this.hasAttribute("highlight-matches")) {
        const text = row.querySelector<HTMLElement>('[data-part="label"]');
        if (text !== null) {
          text.replaceChildren(
            ...comboboxMatchSegments(entry.label, query).map((segment) => {
              if (!segment.match) return segment.text;
              const mark = this.ownerDocument.createElement("mark");
              mark.textContent = segment.text;
              return mark;
            }),
          );
        }
      }
    }
    for (const group of own(this, "group")) {
      group.setAttribute("role", "group");
      const heading = group.querySelector<HTMLElement>('[data-part="label"][data-scope="group"]');
      if (heading !== null) {
        heading.id ||= `${compound.listId}-group-${[...own(this, "group")].indexOf(group)}`;
        group.setAttribute("aria-labelledby", heading.id);
      }
    }
    for (const separator of own(this, "separator")) separator.setAttribute("role", "separator");
    for (const empty of own(this, "empty")) empty.hidden = count > 0;
    const status = this.getAttribute("status") ?? "idle";
    for (const region of own(this, "status")) {
      region.setAttribute("role", "status");
      region.setAttribute("aria-live", "polite");
      region.toggleAttribute("data-loading", status === "loading");
      fill(region, "", { count: String(count), query, status });
    }
    for (const value of own(this, "value")) {
      const max = value.hasAttribute("data-max-labels") ? Number(value.getAttribute("data-max-labels")) : undefined;
      value.textContent = values.length === 0 ? (value.getAttribute("data-placeholder") ?? "") : comboboxValueText(labels, max);
    }
    for (const chips of own(this, "chips")) {
      const template = chips.querySelector<HTMLTemplateElement>("template");
      if (template === null) continue;
      for (const old of chips.querySelectorAll('[data-part="chip"][data-rendered]')) old.remove();
      values.forEach((value, index) => {
        const chip = (template.content.firstElementChild?.cloneNode(true) ?? this.ownerDocument.createElement("span")) as HTMLElement;
        chip.setAttribute("data-part", "chip");
        chip.setAttribute("data-rendered", "");
        chip.dataset.value = value;
        const text = chip.querySelector<HTMLElement>("[data-chip-label]");
        if (text !== null) text.textContent = labels[index] ?? value;
        template.before(chip);
      });
    }
    for (const overflow of own(this, "chips-overflow")) fill(overflow, "", { count: String(values.length) });
    const selectAll = compound.selectAllState();
    for (const row of own(this, "select-all")) {
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(selectAll.checked));
      row.toggleAttribute("data-indeterminate", selectAll.indeterminate);
    }
    for (const row of own(this, "create")) {
      const min = Number(row.getAttribute("data-min-length") ?? "1");
      row.setAttribute("role", "option");
      row.hidden = query.trim().length < min;
      row.toggleAttribute("aria-busy", this.pending);
      fill(row, "", { query: query.trim() });
    }
    const name = this.getAttribute("name");
    if (name !== null && this.internals?.setFormValue !== undefined) {
      const data = new FormData();
      for (const value of values) data.append(name, value);
      this.internals.setFormValue(data);
    }
  }

  addEventListener<Name extends keyof ComboboxRootEventMap>(
    type: Name,
    listener: (this: this, event: ComboboxRootEventMap[Name]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener<Name extends keyof HTMLElementEventMap>(
    type: Name,
    listener: (this: this, event: HTMLElementEventMap[Name]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: unknown, options?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, listener as EventListenerOrEventListenerObject, options);
  }
}

registerElement(UiComboboxRootElement.tag, UiComboboxRootElement as unknown as CustomElementConstructor);

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-combobox": InstanceType<typeof UiComboboxElement>;
    "bevelo-combobox-root": UiComboboxRootElement;
  }
}
