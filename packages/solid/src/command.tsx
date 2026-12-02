// The Solid adapter for the command palette primitive.
//
// `commandPrimitive` owns the open graph, the query, the filtered tree and the
// highlight; Solid owns every element. The markup:
//
//   div[role=dialog][data-part=panel] > input[role=combobox]
//                                    + div[data-part=status]
//                                    + div[role=listbox] > div[role=group]...
//                                    + div[data-slot=panel-content]
//
// The palette renders inline, where the host wrote it, rather than under the
// layer root (the same choice ./tooltip.tsx explains).
//
// What stays here, because the kernel has no element:
//
// - the layer behaviours: an outside press closes the palette through
//   `bindDismissals`, Tab cycles inside it through `trapFocus`, and the focus
//   that opened it is remembered and restored. All three are bound on open and
//   released on close, so a closed palette neither swallows presses nor holds
//   focus.
// - the field's focus. The primitive bumps `state.focusRequest`; this wrapper
//   performs the focus after the render that bumped it.
// - the host's shortcut registry. Registering a chord is a host-owned effect
//   with a lifecycle, so the wrapper registers `openShortcut` with `shortcuts`
//   and releases it on cleanup or when either changes.
// - the input's value. Solid assigns the `value` property only when the bound
//   expression changes, so a *controlled* query whose host refused a keystroke
//   would keep the refused character on screen. The extra `onInput` below chains
//   after the primitive's own listener and writes the primitive's query back.
//
// @stable — follows semver.

import { Index, createEffect, onCleanup, splitProps, untrack } from "solid-js";
import type { JSX } from "solid-js";
import type {
  CommandData,
  CommandDismissReason,
  CommandFilterMode,
  CommandGroup,
  CommandItem,
  CommandMatch,
  ShortcutRegistrar,
} from "@bevelo/core";
import { commandPrimitive } from "@bevelo/core/primitives/command";
import type {
  PrimitiveCommandApi,
  PrimitiveCommandOptions,
} from "@bevelo/core/primitives/command";
import { descriptionNodes } from "./headless-props";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, PartOptions } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { CommandInline } from "./command-inline";
import type { CommandApi } from "./command-inline";

const noop = (): void => {};

/** What `ref` receives: the primitive's api plus the panel element. */
export interface CommandHandle {
  readonly api: PrimitiveCommandApi;
  readonly element: HTMLElement;
}

/** The panel's part state, as a render function sees it. */
export interface CommandPartState {
  readonly open: boolean;
  readonly state: "open" | "closed";
  readonly query: string;
  readonly count: number;
}

export type CommandProps = {
  /** A present value makes the palette controlled. */
  open?: boolean;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean;
  /** A present value makes the query controlled; typing is then reported. */
  query?: string;
  /** Placeholder for the search field. */
  placeholder?: string;
  /** The palette's accessible name. */
  label?: string;
  /** The commands, grouped and titled. */
  groups?: readonly CommandGroup[];
  /** Reports the id of the command that was run and closed the palette. */
  onRun?: (id: string) => void;
  /** Reports every open request; the host owns what follows. */
  onOpenChange?: (open: boolean, reason: CommandDismissReason) => void;
  /** Reports typing; required for a controlled query to be useful. */
  onInput?: (query: string) => void;
  /**
   * Overrides label+keyword matching. The inline list also takes a named mode
   * (`"contains"`, `"startsWith"`) or `false` to keep every row.
   */
  filter?: CommandFilterMode;
  /** Structured command data the inline list's `<CommandList>` function child receives as `items`. */
  items?: CommandData;
  /** The inline list's loading status (`"loading"`, `"idle"`, ...). */
  status?: string;
  /** A present value makes the inline list's page stack controlled. */
  pages?: readonly string[];
  onPagesChange?: (pages: string[]) => void;
  /** A one-page stack for `<CommandPage>`. */
  page?: string;
  onPageChange?: (page: string | undefined) => void;
  /** Reports the inline list's highlighted row and its index among the runnable rows. */
  onHighlight?: (value: string | undefined, details: { readonly index: number }) => void;
  /** Receives the api (`open`, `run`, `push`, `pop`, `setValue`, `focus`, ...) while mounted. */
  controller?: Controller<CommandApi>;
  /**
   * A chord that opens the palette, like "mod+k". Structural: any object with a
   * `register` method works — normally `createShortcuts()`.
   */
  shortcuts?: ShortcutRegistrar;
  /** The chord registered with `shortcuts`, e.g. "mod+k". */
  openShortcut?: string;
  /** Id prefix for the field and the listbox. */
  id?: string;
  /** The adapter's stable id seed; `id` wins when both are given. */
  idSeed?: string;
  /** The host's own parts, placed after the palette's rows in the panel. */
  children?: JSX.Element;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: HeadlessPartRender<CommandPartState>;
  /** The panel element, plus the primitive's api once it exists. */
  ref?: (handle: CommandHandle | null) => void;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The names the wrapper owns: everything else is an element prop. */
const OWNED = [
  "open",
  "defaultOpen",
  "query",
  "placeholder",
  "label",
  "groups",
  "onRun",
  "onOpenChange",
  "onInput",
  "filter",
  "shortcuts",
  "openShortcut",
  "id",
  "idSeed",
  "children",
  "render",
  "ref",
  "items",
  "status",
  "pages",
  "onPagesChange",
  "page",
  "onPageChange",
  "onHighlight",
  "controller",
] as const;

/** Stable empty default: a fresh array on every update would look like a change. */
const NO_GROUPS: readonly CommandGroup[] = [];

/** One row's content; the item is an accessor, so a filtered tree keeps it live. */
function CommandItemRow(props: {
  readonly handle: HeadlessHandle<PrimitiveCommandOptions, unknown, unknown>;
  readonly groupIndex: number;
  readonly itemIndex: number;
  readonly item: () => CommandItem;
}): JSX.Element {
  const address: PartOptions = {
    index: props.itemIndex,
    scope: String(props.groupIndex),
  };
  // Every part is read unconditionally: a part the primitive excludes (no icon,
  // no shortcut) renders nothing on its own.
  const icon = usePart(props.handle, "item-icon", () => ({
    children: descriptionNodes(props.item().icon),
  }), undefined, address);
  const label = usePart(props.handle, "option-label", () => ({
    children: props.item().label,
  }), undefined, address);
  const shortcut = usePart(props.handle, "option-shortcut", () => ({
    children: props.item().shortcut,
  }), undefined, address);
  return usePart(props.handle, "option", () => ({
    children: [icon, label, shortcut],
  }), undefined, address);
}

/** One group: its heading and its rows. */
function CommandGroupRow(props: {
  readonly handle: HeadlessHandle<PrimitiveCommandOptions, unknown, unknown>;
  readonly groupIndex: number;
  readonly match: () => CommandMatch;
}): JSX.Element {
  const address: PartOptions = { index: props.groupIndex };
  const heading = usePart(props.handle, "group-label", () => ({
    children: props.match().group.label,
  }), undefined, address);
  return usePart(props.handle, "group", () => ({
    children: [
      heading,
      <Index each={props.match().items}>
        {(item, itemIndex) => (
          <CommandItemRow
            handle={props.handle}
            groupIndex={props.groupIndex}
            itemIndex={itemIndex}
            item={item}
          />
        )}
      </Index>,
    ],
  }), undefined, address);
}

export function Command(props: CommandProps): JSX.Element {
  // The mode is decided once, from the props the host wrote. `"children" in
  // props` asks whether children were written without creating them, which
  // would happen outside the inline list's context.
  const inline = untrack(
    () =>
      props.groups === undefined &&
      props.open === undefined &&
      props.defaultOpen === undefined &&
      !props.openShortcut &&
      ("children" in props || props.items !== undefined || props.pages !== undefined),
  );
  if (inline) return <CommandInline {...props} />;
  return <CommandPalette {...props} />;
}

function CommandPalette(props: CommandProps): JSX.Element {
  const [local, element] = splitProps(props, OWNED);

  const options = () => ({
    ...(local.open === undefined ? {} : { open: local.open }),
    ...(local.defaultOpen === undefined ? {} : { defaultOpen: local.defaultOpen }),
    ...(local.query === undefined ? {} : { query: local.query }),
    placeholder: local.placeholder ?? "Type a command…",
    label: local.label ?? "Command palette",
    groups: local.groups ?? NO_GROUPS,
    ...(local.onRun === undefined ? {} : { onRun: local.onRun }),
    ...(local.onOpenChange === undefined ? {} : { onOpenChange: local.onOpenChange }),
    ...(local.onInput === undefined ? {} : { onInput: local.onInput }),
    ...(typeof local.filter === "function" ? { filter: local.filter } : {}),
    ...(local.shortcuts === undefined ? {} : { shortcuts: local.shortcuts }),
    openShortcut: local.openShortcut ?? "",
    id: local.id ?? "",
    ...(local.idSeed === undefined ? {} : { idSeed: local.idSeed }),
  });

  const handle = usePrimitive(commandPrimitive, options);
  const api = handle.api;
  // Pages and a host-requested highlight belong to the inline list; here they
  // are no-ops, so one controller shape fits both modes.
  const controllerApi: CommandApi = {
    ...api,
    run: (id?: string) => (id === undefined ? api.activeId() !== undefined && (api.runActive(), true) : api.run(id)),
    push: noop,
    pop: noop,
    setValue: noop,
    focus: noop,
  };
  useControllerAttach(local.controller, controllerApi);

  // `api.matches()`/`api.count()` read the kernel's live state, which is not a
  // signal: taking the revision first is what subscribes the calling computation
  // to the instance, so a filter change rebuilds the tree.
  const matches = (): readonly CommandMatch[] => {
    handle.revision();
    return api.matches();
  };
  const count = (): number => {
    handle.revision();
    return api.count();
  };

  let panelNode: HTMLElement | undefined;
  const setPanel = (node: unknown): void => {
    panelNode = node instanceof HTMLElement ? node : undefined;
  };
  // The host's ref receives { api, element }.
  createEffect(() => {
    handle.revision();
    const node = panelNode;
    if (local.ref === undefined) {
      return;
    }
    local.ref(node === undefined ? null : { api, element: node });
  });
  onCleanup(() => {
    local.ref?.(null);
  });

  const countText = (): string => {
    const total = count();
    return total === 0 ? "No commands" : total === 1 ? "1 command" : String(total) + " commands";
  };

  const input = usePart(handle, "input", () => ({}));
  const status = usePart(handle, "status", () => ({
    children: count() > 0 ? countText() : null,
  }));
  const empty = usePart(handle, "empty", () => ({ children: "No commands found" }));
  const list = usePart(handle, "list", () => ({
    children: [
      // `Index` keys by position: a group is addressed by where it sits in the
      // filtered tree, and the filter re-creates its match objects on every
      // change.
      <Index each={matches()}>
        {(match, index) => (
          <CommandGroupRow
            handle={handle as never}
            groupIndex={index}
            match={match}
          />
        )}
      </Index>,
      // The empty status gates itself on the result count.
      empty,
    ],
  }));
  // The body closes the panel: the field and the results are the component's
  // own, so the host's parts follow them. The `data-slot` element is the panel
  // slot.
  const body = (
    <div data-slot="panel-content" style="display: contents">
      {local.children}
    </div>
  );

  return usePart<CommandPartState>(
    handle,
    "root",
    () => ({
      ...element,
      ref: setPanel,
      children: [input, status, list, body],
    }),
    local.render,
  );
}

/** A controller for a `Command`: its api, once it is mounted. */
export function createCommandController(): Controller<CommandApi> {
  return createController<CommandApi>();
}

export {
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandItemIcon,
  CommandItemText,
  CommandList,
  CommandPage,
  CommandSeparator,
  CommandShortcut,
  CommandStatus,
} from "./command-inline";
export type { CommandApi, CommandItemProps, CommandItemState, CommandListState } from "./command-inline";
export type { CommandData, CommandDataItem, CommandFilterMode } from "@bevelo/core";
