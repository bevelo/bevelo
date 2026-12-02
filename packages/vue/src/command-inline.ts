// The inline command list on Vue: `<Command>` with slot content and no palette
// props renders a filtered list the host composes from `<CommandItem>` rows,
// with no dialog and no primitive instance.
//
// The rows register with the list as they mount, so the list knows every row's
// value, label and keywords; core's command-logic decides the filter, the
// highlight and the keys. Pages are a stack: `<CommandPage value>` renders only
// while its value is the top of the stack, and the root page (no value) only
// while the stack is empty.
//
// @stable — follows semver.

import {
  Comment,
  Fragment,
  Text,
  computed,
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
} from "vue";
import type { ComputedRef, InjectionKey, PropType, Ref, SetupContext, VNode, VNodeChild } from "vue";
import {
  commandEntryMatches,
  commandHighlighted,
  commandKeyAction,
  commandRunnable,
  commandTextSegments,
  resolveCommandFilter,
} from "@bevelo/core";
import type {
  CommandData,
  CommandEntry,
  CommandFilter,
  CommandFilterMode,
  PrimitiveCommandApi,
} from "@bevelo/core";
import {
  CommandEmptyPart,
  CommandGroupLabelPart,
  CommandInputPart,
  CommandItemIconPart,
  CommandListPart,
  CommandStatusPart,
} from "./command-parts";

/**
 * The imperative surface a `Command` exposes as `api`, in either mode. The
 * palette's primitive methods are no-ops or empty in the inline list, and the
 * page and focus methods are no-ops in the palette.
 */
export type CommandApi = Omit<PrimitiveCommandApi, "run"> & {
  /** Runs a row by value, the highlighted row when none is given. False when there is nothing to run. */
  run(id?: string): boolean;
  /** Pushes a page onto the stack. */
  push(page: string): void;
  /** Pops the top page. */
  pop(): void;
  /** Highlights a row by value; `null` clears the request. */
  setValue(value: string | null): void;
  /** Focuses the search field. */
  focus(): void;
};

/** What `<CommandEmpty>` and `<CommandStatus>` slots receive. */
export interface CommandListState {
  readonly empty: boolean;
  readonly loading: boolean;
  readonly count: number;
  readonly query: string;
  readonly status: string;
}

/** What a `<CommandItem>` slot receives. */
export interface CommandItemState {
  readonly highlighted: boolean;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly error: unknown;
}

interface InlineEntry extends CommandEntry {
  readonly groups: readonly symbol[];
  readonly run: () => void;
}

interface InlineScope {
  readonly query: Ref<string>;
  readonly highlighted: ComputedRef<string | undefined>;
  readonly filter: ComputedRef<CommandFilter>;
  readonly state: ComputedRef<CommandListState>;
  readonly items: ComputedRef<CommandData>;
  readonly page: ComputedRef<string | undefined>;
  setQuery(query: string): void;
  highlight(value: string | undefined): void;
  push(page: string): void;
  register(key: symbol, entry: () => InlineEntry): void;
  unregister(key: symbol): void;
  groupMatches(group: symbol): boolean;
  report(value: string): void;
}

const INLINE: InjectionKey<InlineScope> = Symbol("command-inline");
const GROUP: InjectionKey<readonly symbol[]> = Symbol("command-group");
const ITEM: InjectionKey<{ readonly label: () => string; readonly shortcut: () => string }> = Symbol("command-item");

/** Props the inline list reads from `<Command>`. */
export interface InlineCommandProps {
  readonly query?: string | undefined;
  readonly label?: string | undefined;
  readonly items?: CommandData | undefined;
  readonly status?: string | undefined;
  readonly pages?: readonly string[] | undefined;
  readonly page?: string | undefined;
  readonly filter?: CommandFilterMode | undefined;
  readonly controller?: { api?: CommandApi } | undefined;
}

const NO_ITEMS: CommandData = [];

/** The palette methods an inline list has no use for: it is always open and owns no ids. */
const inlinePaletteStubs = {
  isOpen: () => true,
  open: () => {},
  close: () => {},
  toggle: () => {},
  matches: () => [],
  options: () => [],
  active: () => undefined,
  runItem: () => {},
  move: () => {},
  inputId: () => "",
  listboxId: () => "",
  optionId: () => "",
  groupLabelId: () => "",
  instanceId: () => "",
} as const;

/** The inline list's setup: state, the provided scope, and the root's render. */
export function setupInlineCommand(
  props: InlineCommandProps,
  { attrs, slots, emit, expose }: Pick<SetupContext, "attrs" | "slots" | "expose"> & {
    emit: (event: string, ...args: unknown[]) => void;
  },
): () => VNodeChild {
  const ownQuery = ref("");
  const query = computed(() => props.query ?? ownQuery.value);
  const requested = ref<string | undefined>(undefined);
  const ownPages = ref<readonly string[]>(props.page === undefined ? [] : [props.page]);
  const pages = computed(() => props.pages ?? (props.page === undefined ? ownPages.value : [props.page]));
  const page = computed(() => pages.value[pages.value.length - 1]);
  const filter = computed(() => resolveCommandFilter(props.filter));
  const registry = shallowRef<ReadonlyMap<symbol, () => InlineEntry>>(new Map());
  const entries = computed(() => [...registry.value.values()].map((read) => read()));
  const runnable = computed(() => commandRunnable(entries.value, query.value, filter.value));
  const highlighted = computed(() => commandHighlighted(runnable.value, requested.value));
  const status = computed(() => props.status ?? "idle");
  const root = ref<HTMLElement | null>(null);

  const state = computed<CommandListState>(() => ({
    empty: !entries.value.some((entry) => commandEntryMatches(entry, query.value, filter.value)),
    loading: status.value === "loading",
    count: runnable.value.length,
    query: query.value,
    status: status.value,
  }));

  const setQuery = (next: string): void => {
    if (props.query === undefined) ownQuery.value = next;
    emit("input", next);
    emit("update:query", next);
  };
  const highlight = (value: string | undefined): void => {
    requested.value = value;
    const index = value === undefined ? -1 : runnable.value.findIndex((entry) => entry.value === value);
    emit("highlight", value, { index });
  };
  const setPages = (next: readonly string[]): void => {
    if (props.pages === undefined) ownPages.value = next;
    emit("pagesChange", [...next]);
    emit("update:pages", [...next]);
    emit("pageChange", next[next.length - 1]);
    emit("update:page", next[next.length - 1]);
  };
  const push = (next: string): void => setPages([...pages.value, next]);
  const pop = (): void => setPages(pages.value.slice(0, -1));
  const run = (value?: string): boolean => {
    const target = value ?? highlighted.value;
    if (target === undefined) return false;
    const entry = entries.value.find((candidate) => candidate.value === target);
    if (entry === undefined) emit("run", target);
    else entry.run();
    return true;
  };

  provide(INLINE, {
    query,
    highlighted,
    filter,
    state,
    items: computed(() => props.items ?? NO_ITEMS),
    page,
    setQuery,
    highlight,
    push,
    register(key, entry) {
      const next = new Map(registry.value);
      next.set(key, entry);
      registry.value = next;
    },
    unregister(key) {
      const next = new Map(registry.value);
      next.delete(key);
      registry.value = next;
    },
    groupMatches(group) {
      return entries.value.some(
        (entry) => entry.groups.includes(group) && commandEntryMatches(entry, query.value, filter.value),
      );
    },
    report(value) {
      emit("run", value);
    },
  });

  const api: CommandApi = {
    ...inlinePaletteStubs,
    query: () => query.value,
    setQuery,
    typeQuery: setQuery,
    activeId: () => highlighted.value,
    run,
    runActive: () => {
      run();
    },
    count: () => runnable.value.length,
    push,
    pop,
    setValue: (value) => highlight(value ?? undefined),
    focus: () => root.value?.querySelector<HTMLInputElement>("input")?.focus(),
  };
  if (props.controller !== undefined) props.controller.api = api;
  onBeforeUnmount(() => {
    if (props.controller !== undefined) delete props.controller.api;
  });
  expose({ api });

  const onKeydown = (event: KeyboardEvent): void => {
    const action = commandKeyAction(runnable.value, highlighted.value, event.key);
    if (action === undefined) return;
    event.preventDefault();
    if (action.kind === "highlight") highlight(action.entry.value);
    else action.entry.run();
  };

  return () =>
    h(
      "div",
      {
        ...attrs,
        ref: root,
        role: "region",
        "aria-label": props.label ?? "Command",
        "data-slot": "command",
        onKeydown,
      },
      slots.default?.(),
    );
}

/** A row's text as a reader hears it: aria-hidden icons and shortcuts are skipped. */
function visibleText(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  if (node instanceof Element && node.getAttribute("aria-hidden") === "true") return "";
  let text = "";
  for (const child of node.childNodes) text += visibleText(child);
  return text;
}

/** Whether rendered slot content shows nothing: no nodes, or only comments and empty fragments. */
function isBlank(content: readonly VNode[] | undefined): boolean {
  if (content === undefined) return true;
  return content.every((node) => {
    if (node.type === Comment) return true;
    if (node.type === Fragment) return isBlank(node.children as VNode[] | undefined);
    if (node.type === Text) return node.children === "";
    return false;
  });
}

function useInline(): InlineScope | undefined {
  return inject(INLINE, undefined);
}

/** The search field. Outside an inline list it is the palette's `input` part. */
export const CommandInput = defineComponent({
  name: "CommandInput",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = useInline();
    return () => {
      if (scope === undefined) return h(CommandInputPart, attrs, slots);
      const hostInput = [attrs["onInput"]].flat().filter((handler) => typeof handler === "function");
      return h("input", {
        type: "text",
        role: "combobox",
        "aria-expanded": "true",
        "data-part": "input",
        ...attrs,
        value: scope.query.value,
        onInput: [
          (event: Event) => {
            scope.setQuery((event.target as HTMLInputElement).value);
          },
          ...hostInput,
        ],
      });
    };
  },
});

/** The listbox. Its slot receives `{ items, highlightedValue }`. */
export const CommandList = defineComponent({
  name: "CommandList",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = useInline();
    return () => {
      if (scope === undefined) {
        return h(CommandListPart, attrs, () => slots.default?.({ items: NO_ITEMS, highlightedValue: undefined }));
      }
      return h(
        "div",
        { role: "listbox", "data-part": "list", ...attrs },
        slots.default?.({ items: scope.items.value, highlightedValue: scope.highlighted.value }),
      );
    };
  },
});

/**
 * Shown while no row matches. Its slot receives the list's state, and a slot
 * that renders nothing (a `v-if` on the loading state) renders no element.
 */
export const CommandEmpty = defineComponent({
  name: "CommandEmpty",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = useInline();
    return () => {
      if (scope === undefined) return h(CommandEmptyPart, attrs, slots);
      const state = scope.state.value;
      if (!state.empty) return null;
      const content = slots.default?.(state);
      if (isBlank(content)) return null;
      return h("div", { "data-part": "empty", ...attrs }, content);
    };
  },
});

/** A polite live region; its slot receives the list's state. */
export const CommandStatus = defineComponent({
  name: "CommandStatus",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = useInline();
    return () =>
      scope === undefined
        ? h(CommandStatusPart, attrs, slots)
        : h(
            "div",
            { role: "status", "aria-live": "polite", "data-part": "status", ...attrs },
            slots.default?.(scope.state.value),
          );
  },
});

/**
 * A titled set of rows, hidden while a query leaves none of them matching. It
 * hides rather than unmounts: its rows stay registered, so the group comes
 * back when a later query matches one of them.
 */
export const CommandGroup = defineComponent({
  name: "CommandGroup",
  inheritAttrs: false,
  props: {
    label: { type: String, required: false },
    heading: { type: String, required: false },
  },
  setup(props, { attrs, slots }) {
    const scope = useInline();
    const id = Symbol("group");
    provide(GROUP, [...inject(GROUP, []), id]);
    return () => {
      const hidden = scope !== undefined && scope.query.value !== "" && !scope.groupMatches(id);
      const title = props.label ?? props.heading;
      return h("div", { role: "group", "data-part": "group", ...attrs, hidden }, [
        title === undefined ? null : h("div", { "data-part": "group-label" }, title),
        slots.default?.(),
      ]);
    };
  },
});

/** A group's heading. Outside an inline list it is the palette's `group-label` part. */
export const CommandGroupLabel = defineComponent({
  name: "CommandGroupLabel",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = useInline();
    return () =>
      scope === undefined
        ? h(CommandGroupLabelPart, attrs, slots)
        : h("div", { "data-part": "group-label", ...attrs }, slots.default?.());
  },
});

/** A row's icon, hidden from assistive technology. `mirror` flips it in right-to-left text. */
export const CommandItemIcon = defineComponent({
  name: "CommandItemIcon",
  inheritAttrs: false,
  props: { mirror: { type: Boolean, default: false } },
  setup(props, { attrs, slots }) {
    const scope = useInline();
    return () => {
      const own = props.mirror ? { "data-mirror": "", ...attrs } : attrs;
      return scope === undefined
        ? h(CommandItemIconPart, own, slots)
        : h("span", { "data-part": "item-icon", "aria-hidden": "true", ...own }, slots.default?.());
    };
  },
});

/** A divider between rows or groups. */
export const CommandSeparator = defineComponent({
  name: "CommandSeparator",
  setup() {
    return () => h("div", { role: "separator", "data-slot": "command-separator" });
  },
});

/**
 * One row. Its value is `value`, else its label; its label is `label`, else its
 * text. Choosing it pushes `page` when given, calls `onSelect` (a returned
 * promise marks the row pending until it settles) and reports `run`.
 */
export const CommandItem = defineComponent({
  name: "CommandItem",
  inheritAttrs: false,
  props: {
    value: { type: String, required: false },
    label: { type: String, required: false },
    keywords: { type: Array as PropType<readonly string[]>, required: false },
    shortcut: { type: String, default: "" },
    page: { type: String, required: false },
    disabled: { type: Boolean, default: false },
    onSelect: { type: Function as PropType<(value: string) => unknown>, required: false },
  },
  setup(props, { attrs, slots }) {
    const scope = useInline();
    const groups = inject(GROUP, []);
    const pending = ref(false);
    const error = shallowRef<unknown>(undefined);
    const slotText = ref("");
    const label = (): string => props.label ?? (slotText.value === "" ? (props.value ?? "") : slotText.value);
    const value = (): string => props.value ?? label();
    const key = Symbol("item");

    const choose = (): void => {
      if (props.disabled) return;
      if (props.page !== undefined) scope?.push(props.page);
      if (props.onSelect !== undefined) {
        try {
          const result = props.onSelect(value());
          if (result instanceof Promise) {
            pending.value = true;
            error.value = undefined;
            result.then(
              () => {
                pending.value = false;
              },
              (reason: unknown) => {
                pending.value = false;
                error.value = reason;
              },
            );
          }
        } catch (reason) {
          error.value = reason;
        }
      }
      scope?.report(value());
    };

    if (scope !== undefined) {
      scope.register(key, () => ({
        value: value(),
        label: label(),
        keywords: props.keywords,
        disabled: props.disabled,
        groups,
        run: choose,
      }));
      onBeforeUnmount(() => scope.unregister(key));
    }
    provide(ITEM, { label, shortcut: () => props.shortcut });

    // Without a `label`, the row's text is read once from what it first
    // rendered, the way a reader would hear it. Reading it on every update
    // would feed a row's own state text (a spinner's label, a
    // `<CommandItemText>` that renders the label) back into its label.
    const element = ref<HTMLElement | null>(null);
    onMounted(() => {
      if (props.label === undefined && element.value !== null) slotText.value = visibleText(element.value);
    });

    return () => {
      const own = value();
      if (scope !== undefined && scope.query.value !== "") {
        const visible = commandEntryMatches(
          { value: own, label: label(), keywords: props.keywords },
          scope.query.value,
          scope.filter.value,
        );
        if (!visible) return null;
      }
      const active = scope?.highlighted.value === own;
      const state: CommandItemState = {
        highlighted: active,
        selected: active,
        disabled: props.disabled,
        pending: pending.value,
        error: error.value,
      };
      return h(
        "div",
        {
          ref: element,
          role: "option",
          tabindex: -1,
          "data-part": "option",
          "data-value": own,
          "aria-selected": active ? "true" : "false",
          "data-active": active ? "" : undefined,
          "data-highlighted": active ? "" : undefined,
          "data-pending": pending.value ? "" : undefined,
          "aria-disabled": props.disabled ? "true" : undefined,
          "data-disabled": props.disabled ? "" : undefined,
          ...attrs,
          onPointermove: () => {
            if (scope !== undefined && !props.disabled && !active) scope.highlight(own);
          },
          onClick: choose,
        },
        slots.default?.(state),
      );
    };
  },
});

/** A row's label. Its slot receives `{ segments }`: the label split around what the query matched. */
export const CommandItemText = defineComponent({
  name: "CommandItemText",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = useInline();
    const item = inject(ITEM, undefined);
    return () => {
      const label = item?.label() ?? "";
      const content =
        slots.default === undefined
          ? label
          : slots.default({ segments: commandTextSegments(label, scope?.query.value ?? "") });
      return h("span", { "data-part": "option-label", ...attrs }, content);
    };
  },
});

/** The row's `shortcut`, or the slot's own content; its slot receives `{ text }`. */
export const CommandShortcut = defineComponent({
  name: "CommandShortcut",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const item = inject(ITEM, undefined);
    return () => {
      const text = item?.shortcut() ?? "";
      return h(
        "span",
        { "data-part": "option-shortcut", "aria-hidden": "true", ...attrs },
        slots.default?.({ text }) ?? text,
      );
    };
  },
});

/**
 * Rows for one page of the stack: `value` names the page, and a page without a
 * value is the root, shown while the stack is empty.
 */
export const CommandPage = defineComponent({
  name: "CommandPage",
  props: {
    value: { type: String, required: false },
    id: { type: String, required: false },
  },
  setup(props, { slots }) {
    const scope = useInline();
    return () => {
      if (scope !== undefined && scope.page.value !== (props.id ?? props.value)) return null;
      return slots.default?.();
    };
  },
});
