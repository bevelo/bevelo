// <bevelo-checkbox-group> — strict custom element: one checkbox per item with a
// shared group label and roving focus. Form-associated: each checked item's
// id is one entry under the host's `name`.
//
// @stable — follows semver.

import { checkboxGroupPrimitive } from "@bevelo/core/primitives/checkbox-group";
import { checkboxGroupParentState, toggleCheckboxGroupAll, toggleCheckboxGroupId } from "@bevelo/core";
import type { CheckboxGroupItem } from "@bevelo/core";
import { reportEvent } from "../runtime/events";
import { defineStrictElement } from "../strict/element";
import type { StrictElementContext } from "../strict/element";
import { formField } from "../strict/form-value";

type Instance = StrictElementContext["instance"];

/** The ids a compound group without a controlled `value` has chosen, per host. */
const chosenByHost = new WeakMap<HTMLElement, readonly string[]>();

/**
 * The ids a `parent` select-all box governs: the `allValues` property, or the
 * `all-values` attribute as a space- or comma-separated list.
 */
function allValuesOf(host: HTMLElement): readonly string[] {
  const property = (host as unknown as { allValues?: unknown }).allValues;
  if (Array.isArray(property)) return property.filter((id): id is string => typeof id === "string");
  return (host.getAttribute("all-values") ?? "").split(/[\s,]+/u).filter((id) => id !== "");
}

function chosenOf(host: HTMLElement, instance: Instance): readonly string[] {
  const options = instance.options() as { value?: readonly string[]; defaultValue?: readonly string[] };
  return options.value ?? chosenByHost.get(host) ?? options.defaultValue ?? [];
}

type ChildBox = HTMLElement & {
  indeterminate?: boolean;
  disabled?: boolean;
  readonly api: { checked(): boolean; setChecked(checked: boolean): void };
};

/** Hosts writing their children's state, whose own change reports are echoes. */
const syncing = new WeakSet<HTMLElement>();

/** The `<bevelo-checkbox>` children that join the group: a `value`, or the `parent` box. */
function childBoxes(host: HTMLElement): ChildBox[] {
  return [...host.querySelectorAll<ChildBox>("bevelo-checkbox")].filter(
    (box) => box.hasAttribute("parent") || (box.getAttribute("value") ?? "") !== "",
  );
}

/** Writes the group's state onto every child box. */
function syncChildren(host: HTMLElement, instance: Instance): void {
  const chosen = chosenOf(host, instance);
  const parentState = checkboxGroupParentState(chosen, allValuesOf(host));
  const disabled = (instance.options() as { disabled?: boolean }).disabled === true;
  const name = host.getAttribute("name");
  for (const box of childBoxes(host)) {
    const parent = box.hasAttribute("parent");
    const checked = parent ? parentState === "checked" : chosen.includes(box.getAttribute("value") ?? "");
    // Through the box's api, not its `checked` property: a `false` property
    // clears the attribute and leaves the box's own state in charge.
    if (box.isConnected && box.api.checked() !== checked) {
      syncing.add(host);
      try {
        box.api.setChecked(checked);
      } finally {
        syncing.delete(host);
      }
    }
    const indeterminate = parent && parentState === "indeterminate";
    if (box.indeterminate !== indeterminate) box.indeterminate = indeterminate;
    if (disabled && box.disabled !== true) box.disabled = true;
    if (name !== null && name !== "" && !box.hasAttribute("name")) box.setAttribute("name", name);
  }
}

export const UiCheckboxGroupElement = defineStrictElement(checkboxGroupPrimitive, {
  tag: "bevelo-checkbox-group",
  form: formField("value", "selected"),
  events: {
    onChange: "bevelo-change",
  },
  properties: ["allValues"],
  // The compound shape: `<bevelo-checkbox value>` children (and one `parent`
  // select-all box) join the group. Their own change events never bubble, so
  // the group hears them in the capture phase, reports the next ids as its own
  // `bevelo-change`, and writes every child's state back.
  bind: (host, instance) => {
    syncChildren(host, instance);
    const changed = (event: Event): void => {
      const box = event.target;
      if (syncing.has(host)) return;
      if (!(box instanceof HTMLElement) || box === host || box.localName !== "bevelo-checkbox") return;
      if (!childBoxes(host).includes(box as ChildBox)) return;
      if ((instance.options() as { disabled?: boolean }).disabled === true) return;
      const chosen = chosenOf(host, instance);
      const next = box.hasAttribute("parent")
        ? toggleCheckboxGroupAll(chosen, allValuesOf(host))
        : toggleCheckboxGroupId(chosen, box.getAttribute("value") ?? "");
      if (next !== undefined) {
        if ((instance.options() as { value?: unknown }).value === undefined) chosenByHost.set(host, next);
        const callback = (host as unknown as { onChange?: unknown }).onChange;
        if (typeof callback === "function") (callback as (ids: string[]) => void)(next);
        reportEvent(host, "bevelo-change", [next]);
      }
      syncChildren(host, instance);
    };
    host.addEventListener("bevelo-change", changed, true);
    return () => host.removeEventListener("bevelo-change", changed, true);
  },
  afterRender: (host, instance) => syncChildren(host, instance),
  compose: ({ part, options, slot }) => {
    const items = (options.items ?? []) as readonly CheckboxGroupItem[];
    if (items.length === 0 && slot.length > 0) return [part("root", [...slot])];
    const rows = items.map((item, index) => {
      const address = { index };
      const control = part("checkbox", [part("indicator", [], {}, address)], {}, address);
      return part("item", [control, part("label", [item.label], {}, address)], { key: item.id }, address);
    });
    return [part("root", rows)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-checkbox-group": InstanceType<typeof UiCheckboxGroupElement>;
  }
}
