// The Vue adapter for `CheckboxGroup`: the primitive owns
// the value-set machine and the roving tab stop; Vue owns the elements and
// focus movement. The chained keydown runs after the primitive's, so the
// active id already names the box to focus.
//
// @stable — follows semver.

import { defineComponent, provide, ref } from "vue";
import type { InjectionKey } from "vue";
import {
  checkboxGroupParentState,
  checkboxGroupPrimitive,
  toggleCheckboxGroupAll,
  toggleCheckboxGroupId,
} from "@bevelo/core";
import type { ChangeDetails, CheckboxGroupChangeReason, CheckboxGroupItem, CheckboxGroupParentState } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(checkboxGroupPrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
});

/** What a `Checkbox` inside a compound `CheckboxGroup` reads and writes. */
export interface CheckboxGroupScope {
  isChecked(id: string): boolean;
  parentState(): CheckboxGroupParentState;
  toggle(id: string): void;
  toggleAll(): void;
  disabled(): boolean;
  name(): string | undefined;
}

/** The compound group's scope, provided to the checkboxes in its default slot. */
export const checkboxGroupScopeKey: InjectionKey<CheckboxGroupScope> = Symbol("checkbox-group-scope");

export const CheckboxGroup = defineComponent({
  name: "CheckboxGroup",
  inheritAttrs: false,
  props: {
    ...schema.props,
    value: { type: Array, required: false },
    defaultValue: { type: Array, required: false },
    label: { type: String, default: "" },
    items: { type: Array, default: () => [] },
    orientation: { type: String, default: "vertical" },
    disabled: { type: Boolean, default: false },
    /** The ids a `parent` select-all checkbox in the default slot governs. */
    allValues: { type: Array, required: false },
    /** The field name each checkbox in the default slot submits under, unless it sets its own. */
    name: { type: String, required: false },
  },
  emits: {
    change: (_ids: string[], _details?: ChangeDetails<CheckboxGroupChangeReason>) => true,
    "update:modelValue": (_ids: string[]) => true,
    "update:value": (_ids: string[]) => true,
  },
  setup(props, { attrs, slots, emit }) {
    const handle = usePrimitive(checkboxGroupPrimitive, schema.bind(props));

    // The compound shape: checkboxes in the default slot join the group
    // through this scope instead of the primitive's items.
    const uncontrolled = ref<readonly string[]>((props.defaultValue as readonly string[] | undefined) ?? []);
    const controlled = (): readonly string[] | undefined =>
      ((props as { modelValue?: unknown }).modelValue ?? props.value) as readonly string[] | undefined;
    const chosen = (): readonly string[] => controlled() ?? uncontrolled.value;
    const all = (): readonly string[] => (props.allValues as readonly string[] | undefined) ?? [];
    const commit = (next: string[] | undefined): void => {
      if (next === undefined || props.disabled) return;
      if (controlled() === undefined) uncontrolled.value = next;
      emit("change", next);
      emit("update:modelValue", next);
      emit("update:value", next);
    };
    provide(checkboxGroupScopeKey, {
      isChecked: (id) => chosen().includes(id),
      parentState: () => checkboxGroupParentState(chosen(), all()),
      toggle: (id) => commit(toggleCheckboxGroupId(chosen(), id)),
      toggleAll: () => commit(toggleCheckboxGroupAll(chosen(), all())),
      disabled: () => props.disabled,
      name: () => props.name,
    });

    return () => {
      const content = slots.default?.();
      if (content !== undefined && (props.items as readonly CheckboxGroupItem[]).length === 0) {
        return renderPart(handle, "root", { ...attrs }, content);
      }
      const rows = (props.items as readonly CheckboxGroupItem[]).map((item, index) => {
        const address = { index };
        const mark = renderPart(handle, "indicator", { key: "mark" }, undefined, address);
        const control = renderPart(
          handle,
          "checkbox",
          { key: "checkbox" },
          [mark],
          address,
        );
        const text = renderPart(handle, "label", { key: "label" }, item.label, address);
        return renderPart(handle, "item", { key: item.id }, [control, text], address);
      });
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, rows);
    };
  },
});

/** Props for `CheckboxGroup`. */
export type CheckboxGroupProps = InstanceType<typeof CheckboxGroup>["$props"];
