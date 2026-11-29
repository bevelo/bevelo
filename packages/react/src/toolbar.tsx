/**
 * @stable
 */
import { createElement } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { ToolbarItem } from "@ui-kit/core";
import { toolbarPrimitive } from "@ui-kit/core/primitives/toolbar";
import type {
  PrimitiveToolbarApi,
  PrimitiveToolbarOptions,
  PrimitiveToolbarState,
} from "@ui-kit/core/primitives/toolbar";
import { descriptionNodes } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { useRovingFocus } from "./roving-focus";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

// The headless path for a toolbar.
//
// The primitive owns the one contract that makes a toolbar a toolbar — the single
// tab stop and the arrows that move it — plus the disabled inheritance a group
// passes to its items and the activation report. This wrapper places the tree the
// host described: a button, a link, a text field, a group of entries or a
// separator, at any depth.
//
// Addressing. A group's entries are nested, so each leaf addresses its part by
// `{ scope: item.value }` rather than by a flat index; the primitive finds the
// entry in the tree and knows its inherited disabled flag. A host that composes
// `ToolbarGroup`/`ToolbarButton` by hand does the same and never flattens.
//
// What stayed the same: the markup (`role=toolbar` root, `data-part` on every
// entry, `data-toolbar-item` on the roving leaves), Enter/Space activating a
// button, Enter on a link navigating rather than being claimed, the text field
// reporting through its own `onInput`, and `onAction` as the older name for
// `onClick`.
//
// `ref` is the toolbar element. A host shortcut that needs to move the tab stop
// passes a controller from `createToolbarController()` as the `controller` prop
// and calls `focusItem(value)` on it.

export type ToolbarProps = {
  /** Which arrow pair moves; also announced to assistive technology. */
  orientation?: "horizontal" | "vertical";
  /** Disables the whole group, not just its look. */
  disabled?: boolean;
  /** Accessible name of the toolbar. */
  label?: string;
  items?: readonly ToolbarItem[];
  /** Reports an activated item. The host owns whatever that action does. */
  onClick?: (value: string) => void;
  /** Older name for `onClick`; folded by the primitive, one call per gesture. */
  onAction?: (value: string) => void;
  /** Replace the toolbar's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  /** The toolbar's element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`focusItem`, `trackFocus`, `activeValue`) while mounted. */
  controller?: Controller<PrimitiveToolbarApi>;
  className?: string;
  style?: CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type ToolbarPrimitiveHandle = HeadlessHandle<
  PrimitiveToolbarOptions,
  PrimitiveToolbarState,
  PrimitiveToolbarApi
>;

/** The part name an entry's kind renders as. */
function partNameOf(item: ToolbarItem): string {
  switch (item.kind) {
    case "separator":
      return "separator";
    case "group":
      return "group";
    case "input":
      return "input";
    case "link":
      return "link";
    default:
      return "button";
  }
}

/**
 * One entry, at any depth. A component of its own because `usePart` is a hook;
 * the hook count is the same in every branch (one `usePart`), so an entry that
 * changes kind keeps the order React already recorded.
 */
function ToolbarNode(props: {
  readonly handle: ToolbarPrimitiveHandle;
  readonly item: ToolbarItem;
  readonly refFor: (value: string) => (node: HTMLElement | null) => void;
}): ReactNode {
  const { item } = props;
  const kind = partNameOf(item);
  const roving = kind === "button" || kind === "link" || kind === "input";

  let children: ReactNode;
  if (item.kind === "group") {
    children = item.items.map((child) =>
      createElement(ToolbarNode, {
        key: child.value,
        handle: props.handle,
        item: child,
        refFor: props.refFor,
      }),
    );
  } else if (item.kind === "separator" || item.kind === "input") {
    // A separator is a divider and a field renders no content.
    children = undefined;
  } else {
    // A button and a link share the icon-plus-label content; `icon` is a
    // description list, converted the way the component rendered it.
    children = descriptionNodes([...(item.icon ?? []), item.label]);
  }

  return usePart(
    props.handle as never,
    kind,
    {
      ...(roving ? { ref: props.refFor(item.value) } : {}),
      children,
    },
    undefined,
    { scope: item.value },
  );
}

export function Toolbar(props: ToolbarProps): ReactElement | null {
  const {
    orientation,
    disabled,
    label,
    items,
    onClick,
    onAction,
    render,
    ref: hostRef,
    controller,
    className,
    style,
    ...element
  } = props;

  const handle = usePrimitive(toolbarPrimitive, {
    ...(orientation === undefined ? {} : { orientation }),
    ...(disabled === undefined ? {} : { disabled }),
    ...(label === undefined ? {} : { label }),
    ...(items === undefined ? {} : { items }),
    ...(onClick === undefined ? {} : { onClick }),
    ...(onAction === undefined ? {} : { onAction }),
  });

  const state = handle.state as unknown as PrimitiveToolbarState;
  const api = handle.api;
  useControllerAttach(controller, api);
  const roving = useRovingFocus(state.focusRequest, state.activeValue);

  const entries: ReactNode[] = (items ?? []).map((item) =>
    createElement(ToolbarNode, {
      key: item.value,
      handle: handle as never,
      item,
      refFor: roving.refFor,
    }),
  );

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      ...(className === undefined ? {} : { className }),
      ...(style === undefined ? {} : { style }),
      ref: hostRef,
      children: entries,
    },
    render as never,
  ) as ReactElement | null;
}

Toolbar.displayName = "toolbar";

export {
  ToolbarButton,
  ToolbarGroup,
  ToolbarInput,
  ToolbarLink,
  ToolbarSeparator,
} from "./toolbar-parts";
export type { ToolbarRootProps } from "./toolbar-parts";

/** A controller for a `Toolbar`: its api, once the toolbar is mounted. */
export function createToolbarController(): Controller<PrimitiveToolbarApi> {
  return createController<PrimitiveToolbarApi>();
}
