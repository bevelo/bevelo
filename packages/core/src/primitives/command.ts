// A command palette on the headless kernel.
//
// The primitive owns the two-state open graph, the query, the highlighted row
// and the filtered tree; every element belongs to the adapter. The parts:
//
//   panel          the `role=dialog` palette box. It is the root: `data-state`,
//                  `hidden`, the fixed centring style and the key handler.
//   input          the search field: `role=combobox`, `aria-controls` the
//                  listbox, `aria-activedescendant` the highlighted row.
//   status         the polite live region that announces the result count.
//   list           the `role=listbox` wrapper.
//   group          one `role=group` section, named by its label.
//   group-label    the section's visible heading.
//   option         one `role=option` row, addressed by `{ index, scope }` where
//                  `scope` is its group's 0-based position.
//   item-icon      the row's decorative icon box, when the item has an icon.
//   option-label   the row's text box.
//   option-shortcut the row's "mod+k" hint, when it has one.
//   empty          the "no commands" status, shown when nothing matches.
//
// Three decisions shape the palette:
//
// 1. Focus never leaves the input. The highlighted row is published through
//    `aria-activedescendant`; rows carry no tabindex at all.
// 2. The panel is anchored to the viewport, not to a trigger, so no positioning
//    engine is involved: `position: fixed` plus a translate.
// 3. `open` and `query` are controlled by presence. A present prop is the truth
//    and a request is reported through `onOpenChange`; an absent one lets the
//    primitive move. A controlled `open` that arrives *changed* resets the
//    palette.
//
// What stays with the adapter, because the kernel has no element:
// the portal, `bindDismissals`/`trapFocus`, remembering and restoring focus, the
// host's shortcut registry, and keeping the input's `value` property in line with
// a controlled query. The primitive publishes `state.focusRequest` when a
// gesture would have focused the field, so the adapter performs the focus.
//
// @stable

import { reportTypedText } from "../bindings/typed-text";
import { definePrimitive } from "../primitive";
import { inputKeyStroke, preventInputDefault } from "../kernel/input";
import { bindCommandInput, bindCommandRoot } from "../bindings/list-popup-behavior";
import type { AttrValue } from "../description";
import { listIntent, moveTarget } from "../foundation/lists";
import type { ListStep } from "../foundation/lists";
import { filterCommandGroups } from "./command-logic";
import type {
  CommandDismissReason,
  CommandFilter,
  CommandGroup,
  CommandItem,
  CommandMatch,
} from "./command-logic";

/** One instance's id source when the host gives none and no adapter seed arrives. */
let instanceCounter = 0;

export type PrimitiveCommandOptions = {
  /** A present value makes the palette controlled. */
  open?: boolean | undefined;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean | undefined;
  /** A present value makes the query controlled; typing is then reported. */
  query?: string | undefined;
  /** Placeholder for the search field. */
  placeholder?: string | undefined;
  /** The palette's accessible name. */
  label?: string | undefined;
  /** The commands, grouped and titled. */
  groups?: readonly CommandGroup[] | undefined;
  /** Reports the id of the command that was run and closed the palette. */
  onRun?: ((id: string) => void) | undefined;
  /** Reports every open request; the host owns what follows. */
  onOpenChange?:
    | ((open: boolean, reason: CommandDismissReason) => void)
    | undefined;
  /** Reports typing; required for a controlled query to be useful. */
  onInput?: ((query: string) => void) | undefined;
  /** Overrides label+keyword matching. */
  filter?: CommandFilter | undefined;
  /** Host shortcut registry for registering `openShortcut`. */
  shortcuts?:
    | {
        register(
          keys: string,
          handler: () => void,
          options?: { readonly id?: string; readonly description?: string },
        ): () => void;
      }
    | undefined;
  /** Shortcut chord that toggles the palette open/closed, e.g. "mod+k". */
  openShortcut?: string | undefined;
  /** Id prefix for the field and the listbox; generated when absent. */
  id?: string | undefined;
  /** The adapter's stable id seed, used when `id` is absent, so SSR ids match. */
  idSeed?: string | undefined;
};

export type PrimitiveCommandState = {
  /** The uncontrolled open value; the `open` prop wins while it is present. */
  internalOpen: boolean;
  /** The uncontrolled query; the `query` prop wins while it is present. */
  internalQuery: string;
  /** The id of the highlighted item, or undefined before a move. */
  active: string | undefined;
  /**
   * The last `open` prop seen. Only a *change* is a transition: a re-render with
   * the same prop must not reset a query the user is typing.
   */
  lastOpenProp: boolean | undefined;
  /** This instance's id prefix. */
  instanceId: string;
  /**
   * Bumped when a gesture would have focused the field. The adapter performs
   * the focus; the kernel has no element.
   */
  focusRequest: number;
};

/** One rendered option, tagged with where it sits in the filtered tree. */
export interface CommandFlatOption {
  readonly groupIndex: number;
  readonly itemIndex: number;
  readonly item: CommandItem;
}

/** The imperative surface an adapter exposes. */
export type PrimitiveCommandApi = {
  /** Whether the palette is open right now. */
  isOpen(): boolean;
  open(): void;
  close(reason?: CommandDismissReason): void;
  toggle(): void;
  /** The query currently in effect. */
  query(): string;
  /** Replaces the query, exactly as typing would. */
  setQuery(value: string): void;
  /** The id of the active option, if one is active. */
  activeId(): string | undefined;
  /** Runs a command by id, even when the filter hides it. False when disabled or unknown. */
  run(id: string): boolean;
  /** The filtered tree the adapter renders. Empty groups are already dropped. */
  matches(): readonly CommandMatch[];
  /** The flattened rows, in reading order. */
  options(): readonly CommandFlatOption[];
  /** The resolved highlight, or undefined when nothing can be highlighted. */
  active(): CommandFlatOption | undefined;
  /** The result count, for the live region. */
  count(): number;
  /** Runs one exact item, as clicking its row does. */
  runItem(item: CommandItem): void;
  /** Runs the resolved highlight, as Enter does. */
  runActive(): void;
  /** One step of the keyboard model. */
  move(step: ListStep): void;
  /** Records typed text and reports it, as the field's input event does. */
  typeQuery(value: string): void;
  /** The field's id. */
  inputId(): string;
  /** The listbox's id, the input's `aria-controls` target. */
  listboxId(): string;
  /** One row's id, the input's `aria-activedescendant` target. */
  optionId(groupIndex: number, itemIndex: number): string;
  /** One section heading's id, the group's `aria-labelledby` target. */
  groupLabelId(groupIndex: number): string;
  /** This instance's id prefix, for an adapter that registers a shortcut. */
  instanceId(): string;
};

/** A part address's group position: `scope` carries the group, `index` the row. */
function groupOf(scope: string | undefined): number {
  if (scope === undefined) {
    return 0;
  }
  const parsed = Number(scope);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}

/** Flattens a filtered tree into reading order. */
function flatten(matched: readonly CommandMatch[]): CommandFlatOption[] {
  const options: CommandFlatOption[] = [];
  for (let groupIndex = 0; groupIndex < matched.length; groupIndex += 1) {
    const match = matched[groupIndex];
    if (match === undefined) {
      continue;
    }
    for (let itemIndex = 0; itemIndex < match.items.length; itemIndex += 1) {
      const item = match.items[itemIndex];
      if (item !== undefined) {
        options.push({ groupIndex, itemIndex, item });
      }
    }
  }
  return options;
}

/**
 * Where the active option is, falling back to the first enabled row.
 *
 * The fallback is what keeps `aria-activedescendant` valid after a query change
 * or a host swapping the groups: the recorded id may no longer exist, and
 * pointing at a removed node would make a screen reader say nothing.
 */
function resolveActiveIndex(
  options: readonly CommandFlatOption[],
  current: string | undefined,
): number {
  if (current !== undefined) {
    const found = options.findIndex((option) => option.item.id === current);
    if (found !== -1) {
      return found;
    }
  }
  return options.findIndex((option) => option.item.disabled !== true);
}

interface CommandViewCacheEntry {
  readonly groups: readonly CommandGroup[];
  readonly query: string;
  readonly filter: PrimitiveCommandOptions["filter"];
  readonly matched: CommandMatch[];
  readonly flattened: CommandFlatOption[];
  readonly rowsByGroup: CommandFlatOption[][];
}

let cachedCommandView: CommandViewCacheEntry | undefined;

function filteredCommandView(
  groups: readonly CommandGroup[] | undefined,
  query: string,
  filter: PrimitiveCommandOptions["filter"],
): CommandViewCacheEntry {
  const safeGroups = groups ?? [];
  if (
    cachedCommandView !== undefined &&
    cachedCommandView.groups === safeGroups &&
    cachedCommandView.query === query &&
    cachedCommandView.filter === filter
  ) {
    return cachedCommandView;
  }
  const matched = filterCommandGroups(safeGroups, query, filter);
  const flattened = flatten(matched);
  const rowsByGroup: CommandFlatOption[][] = matched.map(() => []);
  for (const row of flattened) {
    const bucket = rowsByGroup[row.groupIndex];
    if (bucket !== undefined) {
      bucket[row.itemIndex] = row;
    }
  }
  cachedCommandView = { groups: safeGroups, query, filter, matched, flattened, rowsByGroup };
  return cachedCommandView;
}

let cachedCommandActiveList: readonly CommandFlatOption[] | undefined;
let cachedCommandActiveId: string | undefined;
let cachedCommandActiveRow: CommandFlatOption | undefined;

function activeCommandRow(
  flattened: readonly CommandFlatOption[],
  activeId: string | undefined,
): CommandFlatOption | undefined {
  if (cachedCommandActiveList === flattened && cachedCommandActiveId === activeId) {
    return cachedCommandActiveRow;
  }
  const idx = resolveActiveIndex(flattened, activeId);
  const row = idx === -1 ? undefined : flattened[idx];
  cachedCommandActiveList = flattened;
  cachedCommandActiveId = activeId;
  cachedCommandActiveRow = row;
  return row;
}

export const commandPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveCommandOptions,
  PrimitiveCommandState,
  PrimitiveCommandApi
>({
  name: "command",
  defaults: {
    defaultOpen: false,
    placeholder: "Type a command…",
    label: "Command palette",
    groups: [],
    openShortcut: "",
    id: "",
    idSeed: "",
  },
  options: {
    open: "boolean",
    defaultOpen: "boolean",
    query: "string",
    placeholder: "string",
    label: "string",
    groups: "value",
    onRun: "callback",
    onOpenChange: "callback",
    onInput: "callback",
    filter: "callback",
    shortcuts: "value",
    openShortcut: "string",
    id: "id",
    idSeed: "id",
  },
  live: ["active"],
  state: (options) => {
    const seed = options.id ?? "";
    const adapterSeed = options.idSeed ?? "";
    const open = options.open ?? options.defaultOpen === true;
    return {
      internalOpen: open,
      internalQuery: options.query ?? "",
      active: undefined,
      lastOpenProp: options.open,
      instanceId:
        seed !== ""
          ? seed
          : adapterSeed !== ""
            ? adapterSeed
            : `command-${(instanceCounter += 1)}`,
      // A palette opened by default has no transition to learn it from, so its
      // first render is already the "focus the field" request.
      focusRequest: open ? 1 : 0,
    };
  },
  // A changed controlled `open` is a transition: opening resets the palette
  // (query, highlight, focus) and closing just closes. Repeating the same prop
  // is not a transition, which is what keeps a typed query alive.
  sync: (options, state) => {
    const partial: Partial<PrimitiveCommandState> = {};
    if (options.open !== undefined) {
      if (options.open !== state.lastOpenProp) {
        partial.lastOpenProp = options.open;
        if (options.open) {
          partial.internalOpen = true;
          partial.active = undefined;
          if (options.query === undefined) {
            partial.internalQuery = "";
          }
          partial.focusRequest = state.focusRequest + 1;
        } else {
          partial.internalOpen = false;
        }
      }
    } else if (state.lastOpenProp !== undefined) {
      // The host dropped control; the internal state keeps where it was.
      partial.lastOpenProp = undefined;
    }
    return Object.keys(partial).length === 0 ? undefined : partial;
  },
  api: ({ get, set, options, emit, notify }) => {
    const isOpen = (): boolean => options().open ?? get().internalOpen;
    const query = (): string => options().query ?? get().internalQuery;
    const matches = (): readonly CommandMatch[] =>
      filterCommandGroups(options().groups ?? [], query(), options().filter);
    const optionsList = (matched?: readonly CommandMatch[]): readonly CommandFlatOption[] =>
      flatten(matched ?? matches());
    const active = (): CommandFlatOption | undefined => {
      const list = optionsList();
      const index = resolveActiveIndex(list, get().active);
      return index === -1 ? undefined : list[index];
    };
    const count = (): number => optionsList().length;

    const runItem = (item: CommandItem): void => {
      item.run?.();
      emit("onRun", item.id);
      request(false, "run");
    };

    /**
     * Asks for an open value. A controlled palette only reports the request —
     * the host owns what follows — and an uncontrolled one moves and reports.
     */
    function request(target: boolean, reason: CommandDismissReason): void {
      const current = options();
      if (current.open !== undefined) {
        emit("onOpenChange", target, reason);
        return;
      }
      // A request for the state the palette is already in is not a transition:
      // it neither resets the query nor reports.
      if (target === get().internalOpen) {
        return;
      }
      if (target) {
        set({
          internalOpen: true,
          active: undefined,
          // Only an uncontrolled query is cleared: a controlled one is the
          // host's, and is reported rather than rewritten.
          ...(current.query === undefined ? { internalQuery: "" } : {}),
          focusRequest: get().focusRequest + 1,
        });
        emit("onOpenChange", true, reason);
        return;
      }
      set({ internalOpen: false });
      emit("onOpenChange", false, reason);
    }

    const runActive = (): void => {
      const option = active();
      if (option === undefined || option.item.disabled === true) {
        return;
      }
      runItem(option.item);
    };

    const typeQuery = (value: string): void => {
      if (options().query === undefined) {
        set({ internalQuery: value });
      }
      emit("onInput", value);
      // A new query invalidates the recorded row; the parts fall back to the
      // first enabled match.
      set({ active: undefined });
      const queryValue = options().query;
      if (queryValue !== undefined && queryValue !== value) {
        notify();
      }
    };

    return {
      isOpen,
      open: () => request(true, "imperative"),
      close: (reason) => request(false, reason ?? "imperative"),
      toggle: () => request(!isOpen(), "imperative"),
      query,
      setQuery: typeQuery,
      typeQuery,
      activeId: () => get().active,
      run(id) {
        for (const group of options().groups ?? []) {
          for (const item of group.items) {
            if (item.id !== id) {
              continue;
            }
            if (item.disabled === true) {
              return false;
            }
            runItem(item);
            return true;
          }
        }
        return false;
      },
      matches,
      options: optionsList,
      active,
      count,
      runItem,
      runActive,
      move(step) {
        const list = optionsList();
        const current = list[resolveActiveIndex(list, get().active)]?.item.id ?? null;
        const rows = list.map((option) => ({
          id: option.item.id,
          disabled: option.item.disabled === true,
        }));
        const target = moveTarget(rows, current, step, { wrap: false });
        if (target !== null) {
          set({ active: target });
        }
      },
      inputId: () => get().instanceId + "-input",
      listboxId: () => get().instanceId + "-listbox",
      optionId: (groupIndex, itemIndex) =>
        get().instanceId +
        "-option-" +
        String(groupIndex) +
        "-" +
        String(itemIndex),
      groupLabelId: (groupIndex) => get().instanceId + "-group-" + String(groupIndex),
      instanceId: () => get().instanceId,
    };
  },
  slots: (state, options) => {
    const label = options.label ?? "";
    const placeholder = options.placeholder ?? "";
    // The resolved open value: the prop wins while it is present.
    const open = options.open ?? state.internalOpen;
    const view = filteredCommandView(
      options.groups,
      options.query ?? state.internalQuery,
      options.filter,
    );
    const matched = view.matched;
    const flattened = view.flattened;
    const total = flattened.length;
    const active = activeCommandRow(flattened, state.active);
    const ids = {
      input: state.instanceId + "-input",
      listbox: state.instanceId + "-listbox",
      option: (groupIndex: number, itemIndex: number) =>
        state.instanceId +
        "-option-" +
        String(groupIndex) +
        "-" +
        String(itemIndex),
      group: (groupIndex: number) => state.instanceId + "-group-" + String(groupIndex),
    };

    /** The row this address names, or undefined when the address is stale. */
    const rowAt = (at: {
      readonly index?: number;
      readonly scope?: string;
    }): CommandFlatOption | undefined => view.rowsByGroup[groupOf(at.scope)]?.[at.index ?? 0];

    return {
      root: {
        tag: "div",
        role: "dialog",
        state: (current) => ({
          open: open,
          state: open ? "open" : "closed",
          query: options.query ?? current.internalQuery,
          count: total,
        }),
        attrs: (_current) => ({
          role: "dialog",
          "aria-label": label,
          "data-state": open ? "open" : "closed",
          "data-part": "panel",
          "data-slot": "command",
          hidden: open ? undefined : true,
          // Anchored to the viewport, not to a trigger: no positioning engine,
          // nothing to measure and nothing to flip.
          style: [
            "position: fixed",
            "left: 50%",
            "top: 50%",
            "transform: translate(-50%, -50%)",
            "z-index: 1000",
          ].join("; "),
        }),
        on: (_current, _options, ctx) => ({
          keydown: (event) => {
            const stroke = inputKeyStroke(event);
            if (stroke === undefined || !ctx.api.isOpen()) {
              return;
            }
            const key = stroke.key;
            const intent = listIntent(stroke);
            if (intent === undefined) {
              if (key === "Escape" || key === "Esc") {
                ctx.api.close("escape-key");
                preventInputDefault(event);
              }
              return;
            }
            if (intent.kind === "type") {
              // The field types it.
              return;
            }
            if (intent.kind === "activate") {
              if (key === " " || key === "Spacebar") {
                // A space in the palette's field belongs to the query.
                return;
              }
              preventInputDefault(event);
              ctx.api.runActive();
              return;
            }
            preventInputDefault(event);
            ctx.api.move(intent.step);
          },
        }),
        bind: (el, ctx) => bindCommandRoot(el, ctx),
      },
      input: {
        tag: "input",
        role: "combobox",
        state: (current) => ({
          query: options.query ?? current.internalQuery,
          open: open,
        }),
        attrs: (current) => ({
          id: ids.input,
          type: "text",
          role: "combobox",
          value: options.query ?? current.internalQuery,
          placeholder,
          "aria-label": label,
          "aria-controls": ids.listbox,
          "aria-expanded": open ? "true" : "false",
          "aria-autocomplete": "list",
          autocomplete: "off",
          spellcheck: false,
          "data-part": "input",
          "data-slot": "command-input",
        }),
        live: (current, opts) => {
          const isOpenNow = opts.open ?? current.internalOpen;
          const currentQuery = opts.query ?? current.internalQuery;
          const currentView = filteredCommandView(opts.groups, currentQuery, opts.filter);
          const currentActive = activeCommandRow(currentView.flattened, current.active);
          return {
            "aria-activedescendant":
              isOpenNow && currentActive !== undefined
                ? current.instanceId +
                  "-option-" +
                  String(currentActive.groupIndex) +
                  "-" +
                  String(currentActive.itemIndex)
                : undefined,
          };
        },
        on: (_current, _options, ctx) => ({
          input: (event) => {
            const target = event.target as { readonly value?: unknown } | null;
            const next = target?.value;
            if (typeof next !== "string") {
              return;
            }
            reportTypedText(event, () => ctx.api.typeQuery(next), ctx.api.query, options.query !== undefined);
          },
        }),
        bind: (el, ctx) => bindCommandInput(el, ctx),
      },
      status: {
        tag: "div",
        state: () => ({ count: total }),
        attrs: () => ({
          role: total > 0 ? "status" : undefined,
          "aria-live": total > 0 ? "polite" : undefined,
          "data-part": "status",
          "data-slot": "command-status",
          "data-count": total,
        }),
      },
      list: {
        tag: "div",
        role: "listbox",
        state: () => ({ count: total }),
        attrs: () => ({
          id: ids.listbox,
          role: "listbox",
          "aria-label": label + " results",
          "data-part": "list",
          "data-slot": "command-list",
        }),
      },
      group: {
        tag: "div",
        role: "group",
        when: (_current, _options, address) => address.index !== undefined &&
          address.index >= 0 &&
          address.index < matched.length,
        state: (_current, _options, address) => {
          const groupIndex = address.index ?? 0;
          const match = matched[groupIndex];
          return {
            id: match?.group.id ?? "",
            label: match?.group.label ?? "",
            index: groupIndex,
          };
        },
        attrs: (_current, _options, address) => {
          const groupIndex = address.index ?? 0;
          const match = matched[groupIndex];
          return {
            role: "group",
            "data-slot": "command-group",
            "data-group": match?.group.id ?? "",
            "aria-labelledby": ids.group(groupIndex),
          };
        },
      },
      "group-label": {
        tag: "div",
        when: (_current, _options, address) => {
          const groupIndex = address.index ?? 0;
          return groupIndex >= 0 && groupIndex < matched.length;
        },
        state: (_current, _options, address) => {
          const match = matched[address.index ?? 0];
          return { label: match?.group.label ?? "" };
        },
        attrs: (_current, _options, address) => ({
          id: ids.group(address.index ?? 0),
          "data-part": "group-label",
          "data-slot": "command-group-label",
        }),
      },
      option: {
        tag: "div",
        role: "option",
        selects: (current, opts, address) => {
          const currentQuery = opts.query ?? current.internalQuery;
          const currentView = filteredCommandView(opts.groups, currentQuery, opts.filter);
          const g = groupOf(address.scope);
          const i = address.index ?? 0;
          const row = currentView.rowsByGroup[g]?.[i];
          return [
            opts.open ?? current.internalOpen,
            row?.item.id,
            row?.item.label,
            row?.item.disabled === true,
            row?.item.shortcut,
            current.instanceId,
            g,
            i,
          ];
        },
        when: (_current, _options, address) => rowAt(address) !== undefined,
        state: (_current, _options, address) => {
          const row = rowAt(address);
          return {
            id: row?.item.id ?? "",
            label: row?.item.label ?? "",
            item: row?.item,
            groupIndex: row?.groupIndex ?? 0,
            itemIndex: row?.itemIndex ?? 0,
            active:
              row !== undefined &&
              active !== undefined &&
              active.groupIndex === row.groupIndex &&
              active.itemIndex === row.itemIndex,
            disabled: row?.item.disabled === true,
            value: row?.item.id ?? "",
            shortcut: row?.item.shortcut ?? "",
          };
        },
        attrs: (_current, _options, address) => {
          const row = rowAt(address);
          const item = row?.item;
          const attrs: Record<string, AttrValue> = {
            id: row === undefined ? undefined : ids.option(row.groupIndex, row.itemIndex),
            role: "option",
            "aria-disabled": item?.disabled === true ? "true" : undefined,
            "data-value": item?.id ?? "",
            "data-part": "option",
            "data-slot": "command-item",
            "data-disabled": item?.disabled === true ? "" : undefined,
          };
          return attrs;
        },
        live: (current, opts, address) => {
          const currentQuery = opts.query ?? current.internalQuery;
          const currentView = filteredCommandView(opts.groups, currentQuery, opts.filter);
          const g = groupOf(address.scope);
          const i = address.index ?? 0;
          const row = currentView.rowsByGroup[g]?.[i];
          const currentActive = activeCommandRow(currentView.flattened, current.active);
          const highlighted =
            row !== undefined &&
            currentActive !== undefined &&
            currentActive.groupIndex === row.groupIndex &&
            currentActive.itemIndex === row.itemIndex;
          return {
            "aria-selected": highlighted ? "true" : "false",
            "data-active": highlighted ? "" : undefined,
            "data-highlighted": highlighted ? "" : undefined,
          };
        },
        on: (_current, _options, ctx, address) => ({
          click: () => {
            const row = rowAt(address);
            if (row !== undefined && row.item.disabled !== true) {
              ctx.api.runItem(row.item);
            }
          },
        }),
      },
      "item-icon": {
        tag: "span",
        when: (_current, _options, address) => {
          const row = rowAt(address);
          return row !== undefined && (row.item.icon?.length ?? 0) > 0;
        },
        state: (_current, _options, address) => {
          const row = rowAt(address);
          return { item: row?.item, icon: row?.item.icon ?? [] };
        },
        attrs: () => ({
          "aria-hidden": "true",
          "data-part": "item-icon",
          "data-slot": "command-item-icon",
        }),
      },
      "option-label": {
        tag: "span",
        when: (_current, _options, address) => rowAt(address) !== undefined,
        state: (_current, _options, address) => {
          const row = rowAt(address);
          return { label: row?.item.label ?? "", item: row?.item };
        },
        attrs: () => ({
          "data-part": "option-label",
          "data-slot": "command-item-text",
        }),
      },
      "option-shortcut": {
        tag: "span",
        when: (_current, _options, address) => {
          const row = rowAt(address);
          return row !== undefined && (row.item.shortcut ?? "") !== "";
        },
        state: (_current, _options, address) => {
          const row = rowAt(address);
          return { shortcut: row?.item.shortcut ?? "" };
        },
        attrs: () => ({
          "data-part": "option-shortcut",
          "data-slot": "command-shortcut",
          "aria-hidden": "true",
        }),
      },
      empty: {
        tag: "div",
        role: "status",
        when: () => total === 0,
        attrs: () => ({
          role: "status",
          "data-part": "empty",
          "data-slot": "command-empty",
        }),
      },
    };
  },
  agent: {
    actions: {
      open: {},
      close: {},
      toggle: {},
      setQuery: { args: { value: "string" } },
      run: { args: { id: "string" } },
    },
  },
});
