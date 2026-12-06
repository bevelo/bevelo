// The Vue adapter for `Autocomplete`: the primitive owns
// the query machine and the visible filtering; Vue owns the input, the rows,
// the blur-close wiring and the input's value re-assertion (the primitive
// refuses characters without a state change).
//
// `v-model` is the chosen value, `v-model:query` the typed text and
// `v-model:open` the popup. The adapter adds what the primitive has no option
// for: `readOnly` keeps the popup shut, `loop` wraps the arrows, `items` lays
// suggestions out in groups and separators (`emptyItems` while the field is
// blank), `status` drives loading, `submitOnSelect` reports `submit` after a
// choice, and `highlight` reports the active suggestion. The `option` slot
// renders a suggestion with its match segments; `status`, `loading`, `empty`,
// `triggerIcon` and `clearIcon` replace the built-in texts and glyphs. The
// component exposes `api` (the primitive's api plus `focus`) through a
// template ref.
//
// @stable — follows semver.

import { computed, defineComponent, h, Fragment, nextTick, onBeforeUnmount, ref, watch } from "vue";
import type { PropType, SlotsType, VNodeChild } from "vue";
import {
  autocompleteItemValues,
  autocompleteLoopStep,
  autocompletePrimitive,
  autocompleteSections,
  matchSegments,
} from "@bevelo/core";
import type { AutocompleteItem, Child, MatchSegment, PrimitiveAutocompleteApi } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNode } from "./describe";
import { vueOptions } from "./options";
import { noop } from "./option-row";

const schema = vueOptions(autocompletePrimitive, {
  modelValue: ["value", "onChange"],
  value: ["value", "onChange"],
  query: ["query", "onInput"],
});

const NO_OPTIONS: readonly string[] = [];

export type { AutocompleteItem, MatchSegment } from "@bevelo/core";

/** A suggestion's icon: a description, a string, or nothing. */
function iconNode(icon: unknown): VNodeChild {
  if (icon === null || icon === undefined || icon === false) {
    return undefined;
  }
  if (typeof icon === "string" || typeof icon === "number" || typeof icon === "bigint") {
    return String(icon);
  }
  if (typeof icon === "object" && "tag" in (icon as object)) {
    return descriptionNode(icon as Child, 0);
  }
  return undefined;
}

/** What the `option` slot receives: the suggestion, whether it is the active row, and its text split around the query. */
export interface AutocompleteOptionSlotProps {
  readonly option: string;
  readonly index: number;
  readonly active: boolean;
  /** `option` split around the field's text, so the matched run can be emphasized. */
  readonly segments: readonly MatchSegment[];
}

/** What the `status`, `loading` and `empty` slots receive. */
export interface AutocompleteStatusSlotProps {
  readonly loading: boolean;
  /** Visible suggestions. */
  readonly count: number;
  /** The field's text. */
  readonly query: string;
  readonly empty: boolean;
  /** The `status` prop, or "loading" / "idle" from `loading`. */
  readonly status: string;
}

/** The exposed `api`: the primitive's api plus focusing the field. */
export interface AutocompleteApi extends PrimitiveAutocompleteApi {
  focus(): void;
}

export const Autocomplete = defineComponent({
  name: "Autocomplete",
  inheritAttrs: false,
  props: {
    ...schema.props,
    options: { type: Array as PropType<readonly string[]>, required: false },
    /** Suggestions with groups and separators; wins over `options`. */
    items: { type: Array as PropType<readonly AutocompleteItem[]>, required: false },
    /** The suggestions while the field is blank, in `items`' shape. */
    emptyItems: { type: Array as PropType<readonly AutocompleteItem[]>, required: false },
    label: { type: String, default: "" },
    id: { type: String, default: "" },
    /** The field shows its value but the popup never opens and nothing commits. */
    readOnly: { type: Boolean, default: false },
    /** "loading" shows the loading status; any string reaches the status slots. */
    status: { type: String, required: false },
    /** The popup, controlled; pair with `v-model:open` or `@open-change`. */
    open: { type: Boolean, default: undefined },
    defaultOpen: { type: Boolean, default: false },
    /** ArrowDown on the last suggestion goes to the first, ArrowUp on the first to the last. */
    loop: { type: Boolean, default: false },
    /** Emits `submit` after a suggestion is chosen. */
    submitOnSelect: { type: Boolean, default: false },
    name: { type: String, required: false },
    form: { type: String, required: false },
    required: { type: Boolean, default: false },
    /** Shown while loading. */
    loadingText: { type: String, default: "Loading" },
    /** Shown when no suggestion matches. */
    emptyText: { type: String, default: "No suggestions" },
  },
  emits: {
    ...schema.emits,
    openChange: (_open: boolean) => true,
    "update:open": (_open: boolean) => true,
    highlight: (_value: string | undefined, _details: { readonly index: number }) => true,
    submit: (_value: string) => true,
  },
  slots: Object as SlotsType<{
    option?: (props: AutocompleteOptionSlotProps) => VNodeChild;
    status?: (props: AutocompleteStatusSlotProps) => VNodeChild;
    loading?: (props: AutocompleteStatusSlotProps) => VNodeChild;
    empty?: (props: AutocompleteStatusSlotProps) => VNodeChild;
    triggerIcon?: () => VNodeChild;
    clearIcon?: () => VNodeChild;
  }>,
  setup(props, { attrs, slots, emit, expose }) {
    const fieldText = ref(props.query ?? props.modelValue ?? props.value ?? props.defaultValue ?? "");
    const source = computed(() => {
      if (props.items === undefined) return undefined;
      return fieldText.value.trim() === "" && props.emptyItems !== undefined ? props.emptyItems : props.items;
    });
    const sourceValues = computed(() => (source.value === undefined ? undefined : autocompleteItemValues(source.value)));

    const bound = schema.bind(props);
    const handle = usePrimitive(autocompletePrimitive, () => {
      const given = bound();
      const change = given["onChange"] as ((value: string) => void) | undefined;
      return {
        ...given,
        options: sourceValues.value ?? props.options ?? NO_OPTIONS,
        loading: props.status === "loading" ? true : props.loading,
        ...(props.submitOnSelect
          ? {
              onChange: (value: string) => {
                change?.(value);
                if (value !== "") emit("submit", value);
              },
            }
          : {}),
      };
    });
    const api = handle.api;

    // Gestures the adapter answers: a read-only field closes as soon as it
    // opens, a controlled `open` is restored after the host had its say.
    let syncing = false;
    const syncOpen = (): void => {
      const wanted = props.open;
      if (wanted === undefined || wanted === api.isOpen()) return;
      syncing = true;
      try {
        if (wanted) api.open();
        else api.close();
      } finally {
        syncing = false;
      }
    };
    if (props.open ?? props.defaultOpen) {
      syncing = true;
      api.open();
      syncing = false;
    }

    let lastOpen = api.isOpen();
    let lastActive = api.activeOption();
    const report = (): void => {
      if (props.readOnly && api.isOpen()) {
        api.close();
      }
      fieldText.value = api.text();
      const open = api.isOpen();
      if (open !== lastOpen) {
        lastOpen = open;
        if (!syncing) {
          emit("openChange", open);
          emit("update:open", open);
          if (props.open !== undefined) void nextTick(syncOpen);
        }
      }
      const active = api.activeOption();
      if (active !== lastActive) {
        lastActive = active;
        emit("highlight", active, { index: active === undefined ? -1 : api.visible().indexOf(active) });
      }
    };
    onBeforeUnmount(handle.instance.subscribeLive(report));
    watch(() => props.open, syncOpen);

    let input: HTMLInputElement | null = null;
    const setInput = (node: unknown): void => {
      input = node instanceof HTMLInputElement ? node : null;
    };
    const controller: AutocompleteApi = { ...api, focus: () => input?.focus() };
    expose({ api: controller });

    const onKeydown = (event: KeyboardEvent): void => {
      (attrs["onKeydown"] as ((event: KeyboardEvent) => void) | undefined)?.(event);
      if (event.defaultPrevented) return;
      // A read-only field's arrows would highlight a row behind the shut popup,
      // which Enter could then commit.
      if (props.readOnly && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        return;
      }
      if (!props.loop || !api.isOpen()) return;
      const step = autocompleteLoopStep(event.key, api.visible(), api.activeOption());
      if (step === undefined) return;
      // Prevented here, the primitive's own arrow handler on the same element skips.
      event.preventDefault();
      api.move(step);
    };

    return () => {
      void handle.revision.value;
      const visible = api.visible();
      const text = api.text();
      const statusProps: AutocompleteStatusSlotProps = {
        loading: props.status === "loading" || props.loading === true,
        count: visible.length,
        query: text,
        empty: visible.length === 0,
        status: props.status ?? (props.loading === true ? "loading" : "idle"),
      };
      const labelNode = renderPart(handle, "label", { key: "label" }, props.label);
      const inputNode = renderPart(handle, "input", {
        key: "input",
        ref: setInput,
        onChange: noop,
        readonly: props.readOnly ? true : undefined,
        name: props.name,
        form: props.form,
        required: props.required ? true : undefined,
      });
      const triggerNode = renderPart(handle, "trigger", { key: "trigger" }, [
        h("span", { "aria-hidden": "true" }, slots.triggerIcon?.() ?? "▾"),
      ]);
      const clearNode = props.readOnly
        ? null
        : renderPart(handle, "clear", { key: "clear" }, slots.clearIcon?.() ?? "×");
      const loadingNode = renderPart(
        handle,
        "loading",
        { key: "loading" },
        slots.loading?.(statusProps) ?? props.loadingText,
      );
      const emptyNode = renderPart(handle, "empty", { key: "empty" }, slots.empty?.(statusProps) ?? props.emptyText);
      const statusNode =
        slots.status === undefined
          ? null
          : h("div", { key: "status", role: "status", "data-part": "status" }, [slots.status(statusProps)]);

      const icons = props.optionIcons;
      const row = (option: string, index: number): VNodeChild => {
        const active = (handle.part("option", { index })?.state as { active?: boolean } | undefined)?.active === true;
        const content =
          slots.option !== undefined
            ? [slots.option({ option, index, active, segments: matchSegments(option, text) })]
            : [
                renderPart(handle, "option-icon", { key: `${option}-icon` }, iconNode(icons?.[option]), { index }),
                renderPart(handle, "option-label", { key: `${option}-label` }, option, { index }),
              ];
        return renderPart(handle, "option", { key: option }, [h(Fragment, null, content)], { index });
      };

      let rows: VNodeChild[];
      if (source.value === undefined) {
        rows = visible.map(row);
      } else {
        const groupId = api.listboxId() + "-group-";
        rows = autocompleteSections(source.value, visible).map((section, index) => {
          if (section.kind === "row") return row(section.row.option, section.row.index);
          if (section.kind === "separator") {
            return h("div", { key: `separator:${index}`, role: "separator", "data-part": "separator" });
          }
          return h(
            "div",
            { key: `group:${index}`, role: "group", "data-part": "group", "aria-labelledby": groupId + index },
            [
              h("div", { id: groupId + index, "data-part": "label", "data-scope": "group" }, section.label),
              ...section.rows.map((entry) => row(entry.option, entry.index)),
            ],
          );
        });
      }
      const listbox = renderPart(handle, "listbox", { key: "listbox" }, rows);
      const popup = renderPart(handle, "popup", { key: "popup" }, [
        h(Fragment, null, [loadingNode, emptyNode, listbox]),
      ]);
      return renderPart(handle, "root", { ...attrs, onKeydown }, [
        h(Fragment, null, [labelNode, inputNode, triggerNode, clearNode, statusNode, popup]),
      ]);
    };
  },
});

/** Props for `Autocomplete`. */
export type AutocompleteProps = InstanceType<typeof Autocomplete>["$props"];
