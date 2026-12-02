// The editor mode of `TriggerMenu` on Vue: with slot content, the menu opens
// from a text field (an `editor` adapter, or the `<TriggerMenuInput>` inside
// it) when a trigger character is typed, and the host composes the panel from
// the parts below.
//
// core's trigger-field binding reads the field and loads the items; this file
// keeps its state in a ref and hands it to the parts.
//
// @stable — follows semver.

import { computed, defineComponent, h, inject, onBeforeUnmount, provide, shallowRef, watch } from "vue";
import type { ComputedRef, InjectionKey, PropType, SetupContext, ShallowRef, VNode, VNodeChild } from "vue";
import { Comment, Fragment, Text } from "vue";
import { bindTriggerField, initialTriggerFieldState, insertTriggerItem, textFieldAdapter } from "@bevelo/core";
import type { TextEditorAdapter, TriggerDefinition, TriggerFieldState, TriggerMenuDataItem } from "@bevelo/core";

/** The imperative surface a `TriggerMenu` exposes as `api`, in either mode. */
export interface TriggerMenuApi {
  /** Opens the panel. */
  open(options?: { readonly trigger?: string | undefined }): void;
  /** Closes the panel. */
  close(): void;
  /** Opens a closed panel, or closes an open one. */
  toggle(): void;
  /** Whether the panel is on screen right now. */
  isOpen(): boolean;
  /** Moves focus back to the trigger or the field. */
  focus(): void;
  /** Inserts text into the field at its caret; a no-op on the button. */
  insert(text: string): void;
}

/** What the `select` event's second argument carries. */
export interface TriggerMenuSelectDetails {
  readonly trigger?: string | undefined;
  readonly arguments: Record<string, string>;
  readonly insert: (text: string) => void;
}

/** What `<TriggerMenuEmpty>` and `<TriggerMenuStatus>` slots receive. */
export interface TriggerMenuListState {
  readonly empty: boolean;
  readonly loading: boolean;
  readonly query: string;
  readonly count: number;
  readonly status: string;
}

interface EditorScope {
  readonly state: ShallowRef<TriggerFieldState>;
  readonly open: ComputedRef<boolean>;
  readonly listState: ComputedRef<TriggerMenuListState>;
  setInput(element: HTMLInputElement | HTMLTextAreaElement | null): void;
  insert(text: string): void;
  choose(value: string, label: string | undefined): void;
}

const EDITOR: InjectionKey<EditorScope> = Symbol("trigger-menu-editor");

/** Props the editor mode reads from `<TriggerMenu>`. */
export interface EditorTriggerMenuProps {
  readonly open?: boolean | undefined;
  readonly editor?: TextEditorAdapter | undefined;
  readonly triggers?: readonly TriggerDefinition[] | undefined;
  readonly controller?: { api?: TriggerMenuApi } | undefined;
}

/** The editor mode's setup: the field binding, the provided scope, and the root's render. */
export function setupEditorTriggerMenu(
  props: EditorTriggerMenuProps,
  { attrs, slots, emit, expose }: Pick<SetupContext, "attrs" | "slots" | "expose"> & {
    emit: (event: string, ...args: unknown[]) => void;
  },
): () => VNodeChild {
  const state = shallowRef(initialTriggerFieldState(props.triggers));
  const input = shallowRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const editor = computed<TextEditorAdapter | undefined>(() =>
    props.editor ?? (input.value === null ? undefined : textFieldAdapter(input.value)),
  );
  const open = computed(() => props.open ?? state.value.open);

  watch(
    [editor, () => props.triggers],
    ([target, triggers], _previous, onCleanup) => {
      if (target === undefined || triggers === undefined || triggers.length === 0) return;
      onCleanup(
        bindTriggerField(target, {
          triggers,
          onState: (next) => {
            state.value = next(state.value);
          },
          onQueryChange: (query, details) => emit("queryChange", query, details),
        }),
      );
    },
    { immediate: true },
  );

  const insert = (text: string): void => {
    const target = editor.value;
    if (target === undefined) return;
    target.insertText(text);
    target.focus();
  };
  const setOpen = (next: boolean): void => {
    state.value = { ...state.value, open: next };
  };

  provide(EDITOR, {
    state,
    open,
    listState: computed(() => ({
      empty: state.value.items.length === 0,
      loading: state.value.status === "loading",
      query: state.value.query,
      count: state.value.items.length,
      status: state.value.status,
    })),
    setInput(element) {
      input.value = element;
    },
    insert,
    choose(value, label) {
      const target = editor.value;
      const current = state.value;
      if (target !== undefined) insertTriggerItem(target, current, { value, label });
      setOpen(false);
      const details: TriggerMenuSelectDetails = { trigger: current.trigger?.char, arguments: {}, insert };
      emit("select", value, details);
    },
  });

  const api: TriggerMenuApi = {
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!open.value),
    isOpen: () => open.value,
    focus: () => editor.value?.focus(),
    insert,
  };
  if (props.controller !== undefined) props.controller.api = api;
  onBeforeUnmount(() => {
    if (props.controller !== undefined) delete props.controller.api;
  });
  expose({ api });

  return () => h("div", { "data-slot": "trigger-menu", ...attrs }, slots.default?.());
}

function useEditor(): EditorScope | undefined {
  return inject(EDITOR, undefined);
}

function isBlank(content: readonly VNode[] | undefined): boolean {
  if (content === undefined) return true;
  return content.every((node) => {
    if (node.type === Comment) return true;
    if (node.type === Fragment) return isBlank(node.children as VNode[] | undefined);
    if (node.type === Text) return node.children === "";
    return false;
  });
}

/** The panel's content, in the page only while the menu is open unless `keepMounted`. */
export const TriggerMenuContent = defineComponent({
  name: "TriggerMenuContent",
  inheritAttrs: false,
  props: { keepMounted: { type: Boolean, default: false } },
  setup(props, { attrs, slots }) {
    const scope = useEditor();
    return () => {
      if (scope !== undefined && !scope.open.value && !props.keepMounted) return null;
      return h("div", { "data-slot": "content", ...attrs }, slots.default?.());
    };
  },
});

/** The listbox. Its slot receives `{ items }`: the active trigger's items. */
export const TriggerMenuList = defineComponent({
  name: "TriggerMenuList",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = useEditor();
    return () =>
      h(
        "div",
        { role: "listbox", "data-part": "list", ...attrs },
        slots.default?.({ items: scope?.state.value.items ?? ([] as readonly TriggerMenuDataItem[]) }),
      );
  },
});

/** The text field the menu reads, when the host passes no `editor`. */
export const TriggerMenuInput = defineComponent({
  name: "TriggerMenuInput",
  inheritAttrs: false,
  props: { multiline: { type: Boolean, default: false } },
  setup(props, { attrs }) {
    const scope = useEditor();
    onBeforeUnmount(() => scope?.setInput(null));
    return () =>
      h(props.multiline ? "textarea" : "input", {
        "data-part": "input",
        ...attrs,
        ref: (node: unknown) => {
          scope?.setInput(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement ? node : null);
        },
      });
  },
});

/**
 * One item. Choosing it writes `label` (else `value`) over the trigger and its
 * query, closes the menu and emits `select`; its own `onSelect` runs first
 * with an `insert` for extra text.
 */
export const TriggerMenuItem = defineComponent({
  name: "TriggerMenuItem",
  inheritAttrs: false,
  props: {
    value: { type: String, default: "" },
    label: { type: String, required: false },
    disabled: { type: Boolean, default: false },
    onSelect: {
      type: Function as PropType<(value: string, details: { readonly insert: (text: string) => void }) => void>,
      required: false,
    },
  },
  setup(props, { attrs, slots }) {
    const scope = useEditor();
    return () =>
      h(
        "div",
        {
          role: "option",
          "data-part": "option",
          "aria-disabled": props.disabled ? "true" : undefined,
          "data-disabled": props.disabled ? "" : undefined,
          ...attrs,
          onClick: (event: MouseEvent) => {
            if (!props.disabled) {
              props.onSelect?.(props.value, { insert: scope?.insert ?? (() => {}) });
              scope?.choose(props.value, props.label);
            }
            [attrs["onClick"]].flat().forEach((handler) => {
              if (typeof handler === "function") (handler as (event: MouseEvent) => void)(event);
            });
          },
        },
        slots.default?.(),
      );
  },
});

/**
 * Shown while the active trigger has no items. Its slot receives the list's
 * state, and a slot that renders nothing renders no element.
 */
export const TriggerMenuEmpty = defineComponent({
  name: "TriggerMenuEmpty",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = useEditor();
    return () => {
      const state = scope?.listState.value;
      if (state !== undefined && !state.empty) return null;
      const content = slots.default?.(state);
      if (isBlank(content)) return null;
      return h("div", { "data-part": "empty", ...attrs }, content);
    };
  },
});

/** A status region; its slot receives the list's state. */
export const TriggerMenuStatus = defineComponent({
  name: "TriggerMenuStatus",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = useEditor();
    return () => h("div", { role: "status", "data-part": "status", ...attrs }, slots.default?.(scope?.listState.value));
  },
});

function markup(name: string, tag: string, fixed: Record<string, string>) {
  return defineComponent({
    name,
    setup(_props, { slots }) {
      return () => h(tag, fixed, slots.default?.());
    },
  });
}

/** Help text inside the panel. */
export const TriggerMenuHint = markup("TriggerMenuHint", "div", { "data-part": "hint" });
/** A set of items. */
export const TriggerMenuGroup = markup("TriggerMenuGroup", "div", { role: "group", "data-part": "group" });
/** A group's heading. */
export const TriggerMenuGroupLabel = markup("TriggerMenuGroupLabel", "div", { "data-part": "label", "data-scope": "group" });
/** A divider between items or groups. */
export const TriggerMenuSeparator = markup("TriggerMenuSeparator", "div", { role: "separator", "data-part": "separator" });

/** An item's icon, hidden from assistive technology. `mirror` flips it in right-to-left text. */
export const TriggerMenuItemIcon = defineComponent({
  name: "TriggerMenuItemIcon",
  props: { mirror: { type: Boolean, default: false } },
  setup(props, { slots }) {
    return () =>
      h(
        "span",
        { "data-part": "icon", "aria-hidden": "true", ...(props.mirror ? { "data-mirror": "" } : {}) },
        slots.default?.(),
      );
  },
});
