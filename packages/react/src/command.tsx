// The React adapter for the command palette primitive.
//
// `commandPrimitive` owns the open graph, the query, the filtered tree and the
// highlight; React owns every element. Markup is the view-based component's:
//
//   div[role=dialog][data-part=panel] > input[role=combobox]
//                                    + div[data-part=status]
//                                    + div[role=listbox] > div[role=group]...
//                                    + div[data-slot=panel-content]
//
// The panel is portalled into core's layer root, exactly as the view-based
// component portalled it, and its fixed centring style is the primitive's.
//
// What stays here, because the kernel has no element (plan W1-11):
//
// - the portal and its lifetime. `usePart`'s `portal` flag renders the panel
//   under `layerRoot()` once the client render runs.
// - the layer behaviours: an outside press closes the palette through
//   `bindDismissals`, Tab cycles inside it through `trapFocus`, and the focus
//   that opened it is remembered and restored. All three are bound on open and
//   released on close, so a closed palette neither swallows presses nor holds
//   focus.
// - the field's focus. The primitive bumps `state.focusRequest`; this wrapper
//   performs the focus after the panel is in the document.
// - the host's shortcut registry. Registering a chord is a host-owned effect
//   with a lifecycle, so the wrapper registers `openShortcut` with `shortcuts`
//   and releases it on unmount or when either changes.
// - the input's live `value`. The headless adapter turns the primitive's
//   `value` attribute into a controlled React prop; a no-op change handler keeps
//   React from warning while the primitive's own listener stays on `input`.
//
// @stable — follows semver.

import { Fragment, createElement } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type {
  CommandDismissReason,
  CommandFilter,
  CommandGroup,
  CommandItem,
  ShortcutRegistrar,
} from "@ui-kit/core";
import { commandPrimitive } from "@ui-kit/core/primitives/command";
import type {
  CommandFlatOption,
  PrimitiveCommandApi,
  PrimitiveCommandOptions,
} from "@ui-kit/core/primitives/command";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, PartOptions } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import type { PartElementProps, RenderProp } from "./primitive";

/** The panel's part state, as a render function sees it. */
export interface CommandPartState {
  readonly open: boolean;
  readonly state: "open" | "closed";
  readonly query: string;
  readonly count: number;
}

export type CommandProps = {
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
  /** Older name for `onInput`; folded by the kernel, one call per gesture. */
  onQueryChange?: ((query: string) => void) | undefined;
  /** Overrides label+keyword matching. */
  filter?: CommandFilter | undefined;
  /**
   * A chord that opens the palette, like "mod+k". Structural: any object with a
   * `register` method works — normally `createShortcuts()`.
   */
  shortcuts?: ShortcutRegistrar | undefined;
  /** The chord registered with `shortcuts`, e.g. "mod+k". */
  openShortcut?: string | undefined;
  /** Id prefix for the field and the listbox. */
  id?: string | undefined;
  /** The adapter's stable id seed; `id` wins when both are given. */
  idSeed?: string | undefined;
  /** The host's own parts, placed after the palette's rows in the panel. */
  children?: ReactNode;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<CommandPartState>, CommandPartState> | undefined;
  /** The panel element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives `open()`, `close()`, `toggle()` and the rest of the palette's api while mounted. */
  controller?: Controller<PrimitiveCommandApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const noop = (): void => {};

/** Stable empty default: a fresh array on every render would look like a change. */
const NO_GROUPS: readonly CommandGroup[] = [];

/** One row's content: its icon, label and shortcut. */
function CommandItemRow(props: {
  readonly handle: HeadlessHandle<PrimitiveCommandOptions, unknown, unknown>;
  readonly groupIndex: number;
  readonly itemIndex: number;
  readonly row: CommandFlatOption;
}): ReactNode {
  const address: PartOptions = {
    index: props.itemIndex,
    scope: String(props.groupIndex),
  };
  // Every part is read unconditionally: the hooks cannot be called from a
  // branch, and a part the primitive excludes (no icon, no shortcut) renders
  // null on its own.
  const icon = usePart(props.handle, "item-icon", {
    children: descriptionNodes(props.row.item.icon),
  }, undefined, address);
  const label = usePart(props.handle, "option-label", {
    children: props.row.item.label,
  }, undefined, address);
  const shortcut = usePart(props.handle, "option-shortcut", {
    children: props.row.item.shortcut,
  }, undefined, address);
  return usePart(props.handle, "option", {
    children: createElement(Fragment, null, icon, label, shortcut),
  }, undefined, address);
}

/**
 * One group. A component of its own: the number of groups depends on the
 * filter, and hooks cannot be called from a varying loop in the component that
 * owns the list.
 */
function CommandGroupRow(props: {
  readonly handle: HeadlessHandle<PrimitiveCommandOptions, unknown, unknown>;
  readonly groupIndex: number;
  readonly label: string;
  readonly rows: readonly CommandItem[];
}): ReactNode {
  const heading = usePart(props.handle, "group-label", { children: props.label }, undefined, {
    index: props.groupIndex,
  });
  return usePart(
    props.handle,
    "group",
    {
      children: createElement(
        Fragment,
        null,
        heading,
        ...props.rows.map((item, itemIndex) =>
          createElement(CommandItemRow, {
            key: item.id,
            handle: props.handle,
            groupIndex: props.groupIndex,
            itemIndex,
            row: { groupIndex: props.groupIndex, itemIndex, item },
          }),
        ),
      ),
    },
    undefined,
    { index: props.groupIndex },
  );
}

export function Command(props: CommandProps): ReactNode {
  const {
    open,
    defaultOpen,
    query,
    placeholder = "Type a command…",
    label = "Command palette",
    groups = NO_GROUPS,
    onRun,
    onOpenChange,
    onInput,
    onQueryChange,
    filter,
    shortcuts,
    openShortcut = "",
    id = "",
    idSeed,
    children,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(commandPrimitive, {
    ...(open === undefined ? {} : { open }),
    ...(defaultOpen === undefined ? {} : { defaultOpen }),
    ...(query === undefined ? {} : { query }),
    placeholder,
    label,
    groups,
    ...(onRun === undefined ? {} : { onRun }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
    ...(onInput === undefined ? {} : { onInput }),
    ...(onQueryChange === undefined ? {} : { onQueryChange }),
    ...(filter === undefined ? {} : { filter }),
    ...(shortcuts === undefined ? {} : { shortcuts }),
    openShortcut,
    id,
    ...(idSeed === undefined ? {} : { idSeed }),
  });

  const api = handle.api;
  useControllerAttach(controller, api);
  const matched = api.matches();
  const total = api.count();

  const countText =
    total === 0 ? "No commands" : total === 1 ? "1 command" : String(total) + " commands";

  const input = usePart(handle as never, "input", {
    // React needs a change handler beside a controlled `value`; the primitive's
    // own listener is the `onInput` one.
    onChange: noop,
  });
  const status = usePart(handle as never, "status", {
    children: total > 0 ? countText : null,
  });
  const empty = usePart(handle as never, "empty", { children: "No commands found" });
  const list = usePart(handle as never, "list", {
    children: createElement(
      Fragment,
      null,
      ...matched.map((match, groupIndex) =>
        createElement(CommandGroupRow, {
          key: match.group.id,
          handle: handle as never,
          groupIndex,
          label: match.group.label,
          rows: match.items,
        }),
      ),
      total === 0 ? empty : null,
    ),
  });
  // The body closes the panel: the field and the results are the component's
  // own, so the host's parts follow them. The `data-slot` wrapper is the element
  // the view-based component offered as its panel slot.
  const body = createElement(
    "div",
    { "data-slot": "panel-content", style: { display: "contents" } },
    children,
  );

  return usePart<CommandPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, input, status, list, body),
    },
    render as never,
    // The palette is a layer: the view-based component portalled it into the
    // shared layer root.
    { portal: true },
  );
}

Command.displayName = "Command";

/** A controller for a `Command` palette: its api, once it is mounted. */
export function createCommandController(): Controller<PrimitiveCommandApi> {
  return createController<PrimitiveCommandApi>();
}

export {
  CommandRoot,
  CommandGroupLabel,
  CommandOption,
  CommandItemIcon,
  CommandOptionLabel,
  CommandOptionShortcut,
  CommandStatus,
  CommandEmpty,
  CommandPanel,
  CommandInput,
  CommandList,
} from "./command-parts";
export type { CommandRootProps } from "./command-parts";
