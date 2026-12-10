// The editor mode of `TriggerMenu` on Vue: with slot content, the menu opens
// from a text field when a trigger character is typed, and the host composes
// the panel from the parts below.
//
// core's trigger session owns matching, arguments, dismissal, loading order and
// replacement; this file owns Vue reactivity, slot composition and DOM wiring.
//
// @stable — follows semver.

import {
  computed,
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  onMounted,
  provide,
  shallowRef,
  useId,
  watch,
} from "vue";
import type { ComputedRef, InjectionKey, PropType, SetupContext, ShallowRef, VNode, VNodeChild } from "vue";
import {
  closedTriggerSession,
  createTriggerFieldEditor,
  createTriggerPanel,
  createTriggerSession,
} from "@bevelo/core/trigger-session";
import type {
  TriggerFieldElement,
  TriggerOpenReason,
  TriggerPanel,
  TriggerSelectDetails,
  TriggerSession,
  TriggerSessionEditor,
  TriggerSessionState,
} from "@bevelo/core/trigger-session";
import type { TextEditorAdapter, TriggerDefinition, TriggerMenuDataItem } from "@bevelo/core";
import { isBlank } from "./vue-helpers";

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
export type TriggerMenuSelectDetails = TriggerSelectDetails;

/** What `<TriggerMenuEmpty>` and `<TriggerMenuStatus>` slots receive. */
export interface TriggerMenuListState {
  readonly empty: boolean;
  readonly loading: boolean;
  readonly query: string;
  readonly count: number;
  readonly status: string;
}

/** What `<TriggerMenuList>` receives in addition to the list status. */
export interface TriggerMenuItemsState extends TriggerMenuListState {
  readonly items: readonly TriggerMenuDataItem[];
  readonly open: boolean;
  readonly trigger: string | null;
  readonly argument: string | null;
}

interface EditorScope {
  readonly id: string;
  readonly state: ShallowRef<TriggerSessionState>;
  readonly open: ComputedRef<boolean>;
  readonly listState: ComputedRef<TriggerMenuListState>;
  readonly statusText: ShallowRef<string>;
  readonly naming: ShallowRef<Record<string, string>>;
  readonly session: TriggerSession;
  setInput(element: TriggerFieldElement | null): void;
  setPanel(element: HTMLElement | null): void;
}

const EDITOR: InjectionKey<EditorScope> = Symbol("trigger-menu-editor");
const EMPTY_TRIGGERS: readonly TriggerDefinition[] = [];

/** Props the editor mode reads from `<TriggerMenu>`. */
export interface EditorTriggerMenuProps {
  readonly open?: boolean | undefined;
  readonly modelValue?: boolean | undefined;
  readonly editor?: TextEditorAdapter | TriggerSessionEditor | undefined;
  readonly triggers?: readonly TriggerDefinition[] | undefined;
  readonly autoHighlight?: boolean | undefined;
  readonly controller?: { api?: TriggerMenuApi } | undefined;
}

const idPart = (value: string): string => value.replace(/[^A-Za-z0-9_-]+/gu, "-");

function listNaming(field: HTMLElement, id: string): Record<string, string> {
  const labelledBy = field.getAttribute("aria-labelledby");
  if (labelledBy !== null) return { "aria-labelledby": labelledBy };
  const labels = Array.from((field as { labels?: NodeListOf<HTMLLabelElement> | null }).labels ?? []);
  if (labels.length > 0) {
    return {
      "aria-labelledby": labels.map((label, index) => (label.id ||= `${id}-label-${index}`)).join(" "),
    };
  }
  const label = field.getAttribute("aria-label");
  return label === null ? {} : { "aria-label": label };
}

function isSessionEditor(editor: TextEditorAdapter | TriggerSessionEditor): editor is TriggerSessionEditor {
  const candidate = editor as Partial<TriggerSessionEditor>;
  return (
    typeof candidate.textBefore === "function" &&
    typeof candidate.caret === "function" &&
    typeof candidate.rectAt === "function" &&
    typeof candidate.replace === "function" &&
    typeof candidate.subscribe === "function" &&
    typeof candidate.composing === "function"
  );
}

function callHandlers(value: unknown, event: Event): void {
  for (const handler of Array.isArray(value) ? value : [value]) {
    if (typeof handler === "function") (handler as (event: Event) => void)(event);
  }
}

/** The editor mode's setup: the core session, the provided scope, and the root's render. */
export function setupEditorTriggerMenu(
  props: EditorTriggerMenuProps,
  { attrs, slots, emit, expose }: Pick<SetupContext, "attrs" | "slots" | "expose"> & {
    emit: (event: string, ...args: unknown[]) => void;
  },
): () => VNodeChild {
  const id = `bevelo-trigger-menu-${useId().replace(/[^a-zA-Z0-9_-]/gu, "")}`;
  const state = shallowRef<TriggerSessionState>(closedTriggerSession);
  const input = shallowRef<TriggerFieldElement | null>(null);
  const panel = shallowRef<HTMLElement | null>(null);
  const statusText = shallowRef("");
  const naming = shallowRef<Record<string, string>>({});
  const editorReference: { current: TriggerSessionEditor | undefined } = { current: undefined };

  const target = computed<HTMLElement | null>(() => props.editor?.element ?? input.value);
  const open = computed(() => props.open ?? props.modelValue ?? state.value.open);

  const session = createTriggerSession({
    triggers: () => props.triggers ?? EMPTY_TRIGGERS,
    editor: () => editorReference.current,
    autoHighlight: () => props.autoHighlight ?? true,
    onState: (next) => {
      state.value = next;
    },
    onOpenChange: (next, details) => {
      emit("openChange", next, details);
      emit("update:open", next);
      emit("update:modelValue", next);
    },
    onQueryChange: (query, details) => emit("queryChange", query, details),
    onSelect: (value, details) => emit("select", value, details),
    onStatus: (message) => {
      statusText.value = message;
    },
  });

  // The session follows the field's edits, its caret and its keys. The key
  // listener is in the capture phase, so an open list's Enter wins over the
  // field's own, like a form's submit.
  watch(
    target,
    (node, _previous, onCleanup) => {
      if (node === null) {
        editorReference.current = undefined;
        return;
      }
      const ownEditor = props.editor !== undefined && isSessionEditor(props.editor) ? props.editor : undefined;
      editorReference.current = ownEditor ?? createTriggerFieldEditor(node as TriggerFieldElement);
      const stop = session.attach();
      const document = node.ownerDocument;
      const onKeyDown = (event: KeyboardEvent): void => {
        const targetNode = event.target;
        if (targetNode instanceof Node && node.contains(targetNode)) session.onKeyDown(event);
      };
      document.addEventListener("keydown", onKeyDown, true);
      onCleanup(() => {
        document.removeEventListener("keydown", onKeyDown, true);
        stop();
        editorReference.current = undefined;
      });
    },
    { immediate: true, flush: "post" },
  );

  // The field's fixed ARIA. An <input> is a combobox; a <textarea> stays a
  // textbox, which ARIA forbids `aria-expanded` on.
  watch(
    target,
    (node, _previous, onCleanup) => {
      if (node === null) {
        naming.value = {};
        return;
      }
      const combobox = node.localName === "input";
      node.setAttribute("aria-autocomplete", "list");
      node.setAttribute("aria-haspopup", "listbox");
      if (combobox) node.setAttribute("role", "combobox");
      naming.value = listNaming(node, id);
      onCleanup(() => {
        node.removeAttribute("aria-autocomplete");
        node.removeAttribute("aria-haspopup");
        if (combobox) node.removeAttribute("role");
      });
    },
    { immediate: true, flush: "post" },
  );

  // The field's live ARIA: what it controls, and the option an arrow key chose.
  watch(
    [target, open, () => state.value.highlighted, () => state.value.navigated],
    ([node], _previous, onCleanup) => {
      if (node === null) return;
      if (node.localName === "input") node.setAttribute("aria-expanded", String(open.value));
      if (open.value) node.setAttribute("aria-controls", `${id}-list`);
      else node.removeAttribute("aria-controls");
      const active =
        open.value && state.value.navigated && state.value.highlighted !== null
          ? `${id}-option-${idPart(state.value.highlighted)}`
          : null;
      if (active === null) node.removeAttribute("aria-activedescendant");
      else node.setAttribute("aria-activedescendant", active);
      onCleanup(() => {
        node.removeAttribute("aria-controls");
        node.removeAttribute("aria-activedescendant");
        if (node.localName === "input") node.removeAttribute("aria-expanded");
      });
    },
    { immediate: true, flush: "post" },
  );

  let panelApi: TriggerPanel | undefined;
  const ensurePanel = (): TriggerPanel => {
    panelApi ??= createTriggerPanel({
      isOpen: () => open.value,
      anchorOffset: () => session.anchorOffset(),
      field: () => target.value,
      rectAt: (offset) => editorReference.current?.rectAt(offset) ?? null,
      dismiss: (reason, event) => session.close(reason as TriggerOpenReason, event),
    });
    return panelApi;
  };
  watch(
    [panel, open, state],
    () => {
      ensurePanel().sync(open.value ? panel.value : null);
    },
    { immediate: true, flush: "post" },
  );

  const listState = computed<TriggerMenuListState>(() => ({
    empty: state.value.items.length === 0 && state.value.status !== "loading",
    loading: state.value.status === "loading",
    query: state.value.query,
    count: state.value.items.length,
    status: state.value.status,
  }));

  provide(EDITOR, {
    id,
    state,
    open,
    listState,
    statusText,
    naming,
    session,
    setInput(element) {
      input.value = element;
    },
    setPanel(element) {
      panel.value = element;
    },
  });

  const api: TriggerMenuApi = {
    open: (options) => {
      session.openAt(options?.trigger);
    },
    close: () => session.close(),
    toggle: () => {
      if (open.value) session.close();
      else session.openAt();
    },
    isOpen: () => open.value,
    focus: () => target.value?.focus(),
    insert: (text) => session.insert(text),
  };
  if (props.controller !== undefined) props.controller.api = api;
  onBeforeUnmount(() => {
    panelApi?.dispose();
    panelApi = undefined;
    session.dispose();
    if (props.controller !== undefined) delete props.controller.api;
  });
  expose({ api });

  return () => h("div", { "data-slot": "trigger-menu", ...attrs }, slots.default?.());
}

function useEditor(): EditorScope | undefined {
  return inject(EDITOR, undefined);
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
      return h(
        "div",
        {
          "data-slot": "content",
          id: scope === undefined ? undefined : `${scope.id}-content`,
          onPointerdown: (event: PointerEvent) => event.preventDefault(),
          ...attrs,
          ref: (node: unknown) => scope?.setPanel(node instanceof HTMLElement ? node : null),
        },
        slots.default?.(),
      );
    };
  },
});

/** The listbox. Its slot receives the session's items and list state. */
export const TriggerMenuList = defineComponent({
  name: "TriggerMenuList",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = useEditor();
    return () => {
      const current = scope?.state.value ?? closedTriggerSession;
      const base = scope?.listState.value ?? {
        empty: true,
        loading: false,
        query: "",
        count: 0,
        status: "idle",
      };
      const itemsState: TriggerMenuItemsState = {
        ...base,
        items: current.items,
        open: scope?.open.value ?? false,
        trigger: current.char,
        argument: current.argument,
      };
      return h(
        "div",
        {
          role: "listbox",
          "data-part": "list",
          id: scope === undefined ? undefined : `${scope.id}-list`,
          ...(scope?.naming.value ?? {}),
          ...attrs,
        },
        slots.default?.(itemsState),
      );
    };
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
        "data-slot": "trigger-menu-input",
        ...attrs,
        ref: (node: unknown) => {
          scope?.setInput(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement ? node : null);
        },
      });
  },
});

/**
 * One item. Choosing it writes it over the trigger and its query, closes the
 * menu and emits `select`; its own `onSelect` runs first with an `insert` for
 * extra text.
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
    return () => {
      const highlighted = scope !== undefined && scope.state.value.highlighted === props.value;
      return h(
        "div",
        {
          role: "option",
          "data-part": "option",
          id: scope === undefined ? undefined : `${scope.id}-option-${idPart(props.value)}`,
          "aria-selected": highlighted ? "true" : "false",
          "aria-disabled": props.disabled ? "true" : undefined,
          "data-disabled": props.disabled ? "" : undefined,
          "data-highlighted": highlighted ? "" : undefined,
          onPointermove: (event: PointerEvent) => {
            if (!props.disabled) scope?.session.highlight(props.value);
            callHandlers(attrs["onPointermove"] ?? attrs["onPointerMove"], event);
          },
          onClick: (event: MouseEvent) => {
            if (!props.disabled) {
              props.onSelect?.(props.value, { insert: (text: string) => scope?.session.insert(text) });
              scope?.session.choose(props.value, event);
            }
            callHandlers(attrs["onClick"], event);
          },
          ...attrs,
        },
        slots.default?.(),
      );
    };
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
    onMounted(() => scope?.session.notifyEmptyPart());
    return () => {
      const state = scope?.listState.value;
      if (state !== undefined && !state.empty) return null;
      const content = slots.default?.(state);
      if (isBlank(content)) return null;
      return h(
        "div",
        { "data-part": "empty", role: "status", "aria-live": "polite", "aria-atomic": "true", ...attrs },
        content,
      );
    };
  },
});

/** A status region; its slot receives the list's state. */
export const TriggerMenuStatus = defineComponent({
  name: "TriggerMenuStatus",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = useEditor();
    return () => {
      const state = scope?.listState.value;
      const content = slots.default === undefined ? scope?.statusText.value : slots.default(state);
      return h(
        "div",
        {
          role: "status",
          "aria-live": "polite",
          "aria-atomic": "true",
          "data-part": "status",
          "data-slot": "trigger-menu-status",
          ...attrs,
        },
        content,
      );
    };
  },
});

/** Help text inside the panel. Without slot content it shows the session's argument hint. */
export const TriggerMenuHint = defineComponent({
  name: "TriggerMenuHint",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = useEditor();
    return () => {
      const hint = scope?.state.value.hint ?? "";
      const slotted = slots.default?.();
      const content: string | VNode[] = slotted ?? hint;
      if ((slots.default === undefined && hint === "") || (slotted !== undefined && isBlank(slotted))) return null;
      return h("div", { "data-part": "hint", "aria-hidden": "true", ...attrs }, content);
    };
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
