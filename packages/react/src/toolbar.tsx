/**
 * @stable
 */
import {
  createElement,
  useCallback,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { createRovingFocus, fieldKeepsCaretKey, placeFieldCaret } from "@bevelo/dom";
import type { RovingFocus } from "@bevelo/dom";
import type { ToolbarItem } from "@bevelo/core";
import { toolbarPrimitive } from "@bevelo/core/primitives/toolbar";
import type {
  PrimitiveToolbarApi,
  PrimitiveToolbarOptions,
  PrimitiveToolbarState,
} from "@bevelo/core/primitives/toolbar";
import { descriptionNodes } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import {
  TOOLBAR_ITEM_ATTRIBUTE,
  ToolbarGroupDisabledContext,
  ToolbarScopeContext,
  useToolbarMembership,
} from "./toolbar-context";
import type { ToolbarOrientation, ToolbarScope } from "./toolbar-context";
import {
  mergeProps,
  mergeRefs,
  renderElement,
  useIsomorphicLayoutEffect,
  type PartElementProps,
  type PrimitiveState,
  type RenderProp,
} from "./primitive";

// A toolbar: one labelled row of controls with a single tab stop and arrows
// between them.
//
// Two ways to say what is in it, and they never mix:
//
// - **An item list.** `items` describes every entry — a button, a link, a text
//   field, a group or a separator — and the primitive owns the tab stop by the
//   entry's `value`, the disabled flag a group passes down and the activation
//   report. One prop renders the whole row.
// - **Composed children.** `ToolbarButton`, `ToolbarGroup`, `ToolbarInput`,
//   `ToolbarLink` and `ToolbarSeparator`, plus any `Toggle` or `ToggleGroup`
//   placed among them. Here the tab stop is a fact about the DOM, not about a
//   list: the roving engine on the root reads `[data-toolbar-item]` in document
//   order and writes the tabindex. So a control's position is wherever the host
//   put it, a component rendered through a part (a menu trigger, a number
//   field) is still one item, and nothing has to be flattened into an index.
//
// A control inside reads the toolbar through ./toolbar-context: the orientation,
// whether the toolbar or its group is off, and how to tell the engine that the
// items changed. A `ToggleGroup` uses it to hand its own tab stop over, so a
// group of toggles is no second stop inside the row.
//
// Markup: a `role=toolbar` root, `data-slot` on every part and
// `data-toolbar-item` on the controls the arrows reach. A disabled item keeps
// focus and `aria-disabled`, and refuses the presses and keys that would use
// it; the arrows still travel through it.
//
// `ref` is the toolbar element. A host shortcut that needs the tab stop passes a
// controller from `createToolbarController()` and calls `focus()` on it, or
// `focusItem(value)` on an item list.

export type ToolbarApi = PrimitiveToolbarApi & {
  focus(): void;
};

export type ToolbarProps = {
  /** Which arrow pair moves; also announced to assistive technology. */
  orientation?: ToolbarOrientation;
  /**
   * Whether the arrows wrap from the last control to the first. Defaults to
   * true. Composed children only: an item list clamps at its ends.
   */
  loop?: boolean;
  /** Disables the whole group, not just its look. */
  disabled?: boolean;
  /** Accessible name of the toolbar. */
  label?: string;
  items?: readonly ToolbarItem[];
  children?: ReactNode;
  /** Reports an activated item of an item list. The host owns whatever that action does. */
  onClick?: (value: string) => void;
  /** Replace the toolbar's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  /** The toolbar's element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`focus`, `focusItem`, `trackFocus`, `activeValue`) while mounted. */
  controller?: Controller<ToolbarApi>;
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

/** The state a composed part hands `render` functions and state-based class names. */
export type ToolbarPartState = {
  /** Whether the part is disabled, by itself, its group or the toolbar. */
  readonly disabled: boolean;
  /** The toolbar's orientation. */
  readonly orientation: ToolbarOrientation;
};

/** The state a separator hands `render` functions: the way the line itself runs. */
export type ToolbarSeparatorState = {
  readonly orientation: ToolbarOrientation;
};

type ClassName<State> = string | ((state: State) => string | undefined) | undefined;

type ToolbarPartProps<State> = {
  className?: ClassName<State>;
  style?: CSSProperties;
  children?: ReactNode | ((state: State) => ReactNode);
  /** Replace the part's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<State>, State>;
  ref?: Ref<HTMLElement>;
} & Record<string, unknown>;

/** Props shared by every control the arrows reach. */
type ToolbarItemOwnProps = {
  /**
   * Stops the control from being used. It stays focusable with `aria-disabled`,
   * so the arrows still reach it and a tooltip can say why.
   */
  disabled?: boolean;
  /**
   * Whether a disabled control stays reachable with the arrows. Turn it off to
   * skip it, natively disabled. Defaults to true.
   */
  focusableWhenDisabled?: boolean;
};

export type ToolbarButtonProps = ToolbarItemOwnProps & ToolbarPartProps<ToolbarPartState>;
export type ToolbarLinkProps = ToolbarItemOwnProps & ToolbarPartProps<ToolbarPartState>;
export type ToolbarInputProps = ToolbarItemOwnProps & ToolbarPartProps<ToolbarPartState>;
export type ToolbarGroupProps = {
  /** Disables every control in the group. They stay focusable with `aria-disabled`. */
  disabled?: boolean;
} & ToolbarPartProps<ToolbarPartState>;
export type ToolbarSeparatorProps = ToolbarPartProps<ToolbarSeparatorState>;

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
 * One entry of an item list, at any depth. A component of its own because
 * `usePart` is a hook; the hook count is the same in every branch (one
 * `usePart`), so an entry that changes kind keeps the order React recorded.
 */
function ToolbarNode(props: {
  readonly handle: ToolbarPrimitiveHandle;
  readonly item: ToolbarItem;
}): ReactNode {
  const { item } = props;
  const kind = partNameOf(item);
  let children: ReactNode;
  if (item.kind === "group") {
    children = item.items.map((child) =>
      createElement(ToolbarNode, {
        key: child.value,
        handle: props.handle,
        item: child,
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
      children,
    },
    undefined,
    { scope: item.value },
  );
}

function resolveClassName<State>(value: ClassName<State>, state: State): string | undefined {
  return typeof value === "function" ? value(state) : value;
}

/** The element the toolbar's tab stop is on right now, else the first control. */
function focusToolbarStop(root: HTMLElement | null): void {
  if (root === null) {
    return;
  }
  const stop =
    root.querySelector<HTMLElement>(`[${TOOLBAR_ITEM_ATTRIBUTE}][tabindex="0"]`) ??
    root.querySelector<HTMLElement>(`[${TOOLBAR_ITEM_ATTRIBUTE}]`);
  (stop ?? root).focus();
}

/** Whether a key points away from the start of the row, so a field focus lands at its end. */
function movesForward(event: KeyboardEvent, orientation: ToolbarOrientation, rtl: boolean): boolean {
  if (event.key === "Home") {
    return false;
  }
  if (event.key === "End") {
    return true;
  }
  const forward = orientation === "vertical" ? "ArrowDown" : rtl ? "ArrowLeft" : "ArrowRight";
  return event.key === forward;
}

function isRtl(el: HTMLElement): boolean {
  const direction = getComputedStyle(el).direction;
  if (direction === "rtl" || direction === "ltr") {
    return direction === "rtl";
  }
  return el.closest("[dir]")?.getAttribute("dir")?.toLowerCase() === "rtl";
}

/**
 * The row's one tab stop, as a fact about the DOM.
 *
 * The engine reads `[data-toolbar-item]` in document order, so the controls need
 * no index and no registration: a host nests them however it likes and the
 * arrows follow the markup. A text field keeps the keys that move its caret,
 * and a focus that lands in one puts the caret at the end the move pointed at,
 * so the next press of the same key travels on.
 */
function useToolbarRoving(
  orientation: ToolbarOrientation,
  loop: boolean,
): { readonly rootRef: (node: HTMLElement | null) => void; readonly scopeRefresh: () => void } {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const engine = useRef<RovingFocus | null>(null);
  const queued = useRef(false);

  const scopeRefresh = useCallback(() => {
    if (queued.current) {
      return;
    }
    queued.current = true;
    queueMicrotask(() => {
      queued.current = false;
      engine.current?.refresh();
    });
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (root === null) {
      return;
    }
    const roving = createRovingFocus(root, {
      itemSelector: `[${TOOLBAR_ITEM_ATTRIBUTE}]`,
      orientation,
      loop,
      // Every control stays reachable while disabled, so a person can hear that
      // it exists and why it is off.
      focusableWhenDisabled: true,
      // A pressed toggle is still just an item here: Tab lands where the
      // toolbar's own rules put it, not on whatever happens to be on.
      chooses: false,
      keeps: (item, event) => fieldKeepsCaretKey(event, item),
      onFocus: (item, event) => {
        placeFieldCaret(item, movesForward(event, orientation, isRtl(item)));
      },
    });
    engine.current = roving;
    return () => {
      engine.current = null;
      roving.destroy();
    };
  }, [root, orientation, loop]);

  // Items mount, unmount and change whether the arrows may land on them, and
  // each change is a new set of controls to read.
  useIsomorphicLayoutEffect(() => {
    engine.current?.refresh();
  });

  return { rootRef: setRoot, scopeRefresh };
}

function ToolbarComposed(props: ToolbarProps): ReactElement {
  const {
    orientation = "horizontal",
    loop = true,
    disabled = false,
    label,
    items: _items,
    children,
    onClick,
    render,
    ref: hostRef,
    controller,
    className,
    style,
    ...element
  } = props;
  const rootEl = useRef<HTMLElement | null>(null);
  const { rootRef, scopeRefresh } = useToolbarRoving(orientation, loop);

  const handle = usePrimitive(toolbarPrimitive, {
    orientation,
    disabled,
    ...(label === undefined ? {} : { label }),
    ...(onClick === undefined ? {} : { onClick }),
  });

  const api = handle.api;
  const controllerApi = useMemo<ToolbarApi>(
    () => ({
      ...api,
      focus: () => focusToolbarStop(rootEl.current),
    }),
    [api],
  );
  useControllerAttach(controller, controllerApi);

  const scope = useMemo<ToolbarScope>(
    () => ({ orientation, disabled, refresh: scopeRefresh }),
    [orientation, disabled, scopeRefresh],
  );

  const root = usePart(
    handle as never,
    "root",
    {
      ...element,
      ...(className === undefined ? {} : { className }),
      ...(style === undefined ? {} : { style }),
      ref: mergeRefs(hostRef, rootEl, rootRef),
      children,
    },
    render as never,
  ) as ReactElement;

  return createElement(ToolbarScopeContext.Provider, { value: scope }, root);
}

function ToolbarItems(props: ToolbarProps): ReactElement | null {
  const {
    orientation,
    loop: _loop,
    disabled,
    label,
    items,
    children: _children,
    onClick,
    render,
    ref: hostRef,
    controller,
    className,
    style,
    ...element
  } = props;

  const rootElRef = useRef<HTMLElement | null>(null);
  const handle = usePrimitive(toolbarPrimitive, {
    ...(orientation === undefined ? {} : { orientation }),
    ...(disabled === undefined ? {} : { disabled }),
    ...(label === undefined ? {} : { label }),
    ...(items === undefined ? {} : { items }),
    ...(onClick === undefined ? {} : { onClick }),
  });

  const api = handle.api;
  const controllerApi = useMemo<ToolbarApi>(
    () => ({
      ...api,
      focus: () => focusToolbarStop(rootElRef.current),
    }),
    [api],
  );
  useControllerAttach(controller, controllerApi);
  const entries: ReactNode[] = (items ?? []).map((item) =>
    createElement(ToolbarNode, {
      key: item.value,
      handle: handle as never,
      item,
    }),
  );

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      ...(className === undefined ? {} : { className }),
      ...(style === undefined ? {} : { style }),
      ref: mergeRefs(hostRef, rootElRef),
      children: entries,
    },
    render as never,
  ) as ReactElement | null;
}

export function Toolbar(props: ToolbarProps): ReactElement | null {
  return props.items === undefined
    ? createElement(ToolbarComposed, props)
    : createElement(ToolbarItems, props);
}

Toolbar.displayName = "toolbar";

// ---------------------------------------------------------------------------
// The composed parts
// ---------------------------------------------------------------------------

/**
 * What a control is rendered as. `unknown` until a part given a `render` binds:
 * only a native button carries a `type`, only a button or a field takes a
 * native `disabled`, and anything else needs a button's role and keys.
 */
type ControlElement = "button" | "input" | "link" | "other" | "unknown";

function controlElementOf(el: HTMLElement): Exclude<ControlElement, "unknown"> {
  if (el.tagName === "BUTTON") {
    return "button";
  }
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
    return "input";
  }
  return el.matches("a[href]") ? "link" : "other";
}

/** One control in the row: what it is, whether it is off, and how it is marked. */
interface ToolbarItemBinding {
  readonly state: ToolbarPartState;
  readonly element: ControlElement;
  /** Whether the arrows may land on it, so the engine counts it as an item. */
  readonly focusable: boolean;
  /** Whether it is disabled the native way: out of the tab order and inert. */
  readonly native: boolean;
  /** The marks and data attributes every control in the row carries. */
  readonly attrs: Record<string, unknown>;
  readonly ref: (node: HTMLElement | null) => void;
}

/**
 * Joins a control to the row.
 *
 * The element is measured once it binds, because a part given a `render` may be
 * a span, a link or a field. Until then the part writes neither a `type` nor a
 * native `disabled`, which is also all a server can honestly say.
 *
 * A control the arrows may never land on is left out of the row entirely rather
 * than marked and skipped: a natively disabled button cannot take focus, so an
 * engine that still counted it would move the tab stop onto nothing.
 */
function useToolbarItem(own: ToolbarItemOwnProps, fallback: ControlElement): ToolbarItemBinding {
  const membership = useToolbarMembership();
  const [node, setNode] = useState<HTMLElement | null>(null);
  const disabled = own.disabled === true || (membership?.disabled ?? false);
  const focusable = !disabled || own.focusableWhenDisabled !== false;
  const orientation = membership?.orientation ?? "horizontal";
  const element = node === null ? fallback : controlElementOf(node);
  const native = disabled && !focusable && (element === "button" || element === "input");

  useRefuseWhileDisabled(node, disabled);

  const refresh = membership?.refresh;
  useIsomorphicLayoutEffect(() => {
    refresh?.();
    return refresh;
  }, [refresh, focusable]);

  return {
    state: { disabled, orientation },
    element,
    focusable,
    native,
    attrs: {
      ...(native ? { disabled: true } : {}),
      ...(disabled && !native ? { "aria-disabled": "true" } : {}),
      ...(disabled ? { "data-disabled": "" } : {}),
      "data-orientation": orientation,
      ...(focusable ? { [TOOLBAR_ITEM_ATTRIBUTE]: "" } : {}),
      ...(focusable || native ? {} : { tabIndex: -1 }),
    },
    ref: setNode,
  };
}

/** The item rules a part takes as its own props, with the absent ones left out. */
function ownProps(props: ToolbarItemOwnProps): ToolbarItemOwnProps {
  return {
    ...(props.disabled === undefined ? {} : { disabled: props.disabled }),
    ...(props.focusableWhenDisabled === undefined
      ? {}
      : { focusableWhenDisabled: props.focusableWhenDisabled }),
  };
}

/**
 * While a control is disabled, the presses and keys that would use it never
 * reach it or whatever is rendered through it. They are captured on the
 * element, so a menu trigger or a toggle inside never hears them; the arrows
 * that move between controls are left alone and reach the toolbar's root.
 */
function useRefuseWhileDisabled(node: HTMLElement | null, disabled: boolean): void {
  useIsomorphicLayoutEffect(() => {
    if (node === null || !disabled) {
      return;
    }
    const refuse = (event: Event): void => {
      if (event.type === "keydown") {
        const key = (event as KeyboardEvent).key;
        if (key !== "Enter" && key !== " " && key !== "Spacebar") {
          return;
        }
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    node.addEventListener("click", refuse, true);
    node.addEventListener("keydown", refuse, true);
    return () => {
      node.removeEventListener("click", refuse, true);
      node.removeEventListener("keydown", refuse, true);
    };
  }, [node, disabled]);
}

/**
 * A button in the toolbar. The arrows move between it and the toolbar's other
 * controls, and `render` turns it into whatever the host needs: a menu trigger,
 * a toggle, a link, a span.
 */
export function ToolbarButton(props: ToolbarButtonProps): ReactNode {
  const {
    disabled: _disabled,
    focusableWhenDisabled: _focusableWhenDisabled,
    className,
    style,
    children,
    render,
    ref,
    ...rest
  } = props;
  const item = useToolbarItem(ownProps(props), render === undefined ? "button" : "unknown");
  // Enter and Space on an element the browser does not activate, so a button
  // rendered as a span presses like the button it says it is.
  const onKeyDown = (event: {
    key: string;
    preventDefault: () => void;
    currentTarget: unknown;
  }): void => {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }
    event.preventDefault();
    (event.currentTarget as HTMLElement | null)?.click();
  };
  const kit: Record<string, unknown> = {
    ...(item.element === "button" ? { type: "button" } : {}),
    ...(item.element === "other" ? { role: "button", onKeyDown } : {}),
    ...item.attrs,
    "data-slot": "toolbar-button",
    className: resolveClassName(className, item.state),
    style,
    ref: item.ref,
  };
  return renderElement(
    "button",
    { ...mergeProps(kit, rest, ref === undefined ? {} : { ref }), children } as never,
    render as never,
    item.state,
  );
}
ToolbarButton.displayName = "ToolbarButton";

/**
 * A link in the toolbar. The arrows move between it and the toolbar's other
 * controls; a disabled one keeps its `href` so it stays a link, and refuses the
 * press that would follow it.
 */
export function ToolbarLink(props: ToolbarLinkProps): ReactNode {
  const {
    disabled: _disabled,
    focusableWhenDisabled: _focusableWhenDisabled,
    className,
    style,
    children,
    render,
    ref,
    ...rest
  } = props;
  const item = useToolbarItem(ownProps(props), "link");
  const kit: Record<string, unknown> = {
    ...item.attrs,
    "data-slot": "toolbar-link",
    className: resolveClassName(className, item.state),
    style,
    ref: item.ref,
  };
  return renderElement(
    "a",
    { ...mergeProps(kit, rest, ref === undefined ? {} : { ref }), children } as never,
    render as never,
    item.state,
  );
}
ToolbarLink.displayName = "ToolbarLink";

/**
 * A text field in the toolbar. The arrows move its caret, and leave it only
 * from the end they point at; a disabled one stays focusable and read-only.
 */
export function ToolbarInput(props: ToolbarInputProps): ReactNode {
  const {
    disabled: _disabled,
    focusableWhenDisabled: _focusableWhenDisabled,
    className,
    style,
    children,
    render,
    ref,
    ...rest
  } = props;
  const item = useToolbarItem(ownProps(props), render === undefined ? "input" : "unknown");
  const kit: Record<string, unknown> = {
    ...item.attrs,
    // A field that keeps focus while disabled cannot be edited either.
    ...(item.state.disabled && !item.native ? { readOnly: true } : {}),
    "data-slot": "toolbar-input",
    className: resolveClassName(className, item.state),
    style,
    ref: item.ref,
  };
  return renderElement(
    "input",
    {
      ...mergeProps(kit, rest, ref === undefined ? {} : { ref }),
      ...(children === undefined ? {} : { children }),
    } as never,
    render as never,
    item.state,
  );
}
ToolbarInput.displayName = "ToolbarInput";

/**
 * A group of related controls in the toolbar. `disabled` disables every control
 * in it, toggles and toggle groups included, and the group stays no tab stop of
 * its own.
 */
export function ToolbarGroup(props: ToolbarGroupProps): ReactNode {
  const { disabled, className, style, children, render, ref, ...rest } = props;
  const membership = useToolbarMembership();
  const groupDisabled = disabled === true || (membership?.disabled ?? false);
  const state: ToolbarPartState = {
    disabled: groupDisabled,
    orientation: membership?.orientation ?? "horizontal",
  };
  const refresh = membership?.refresh;
  useIsomorphicLayoutEffect(() => {
    refresh?.();
  }, [refresh, groupDisabled]);
  const kit: Record<string, unknown> = {
    role: "group",
    ...(groupDisabled ? { "data-disabled": "" } : {}),
    "data-orientation": state.orientation,
    "data-slot": "toolbar-group",
    className: resolveClassName(className, state),
    style,
    ...(ref === undefined ? {} : { ref }),
  };
  const content = renderElement(
    "div",
    { ...mergeProps(kit, rest), children } as never,
    render as never,
    state,
  );
  return createElement(ToolbarGroupDisabledContext.Provider, { value: groupDisabled }, content);
}
ToolbarGroup.displayName = "ToolbarGroup";

/** A line between groups of controls. It runs across the toolbar. */
export function ToolbarSeparator(props: ToolbarSeparatorProps): ReactNode {
  const { className, style, children, render, ref, ...rest } = props;
  const membership = useToolbarMembership();
  // A separator divides along the cross axis: a horizontal row's divider is a
  // vertical line.
  const orientation: ToolbarOrientation =
    (membership?.orientation ?? "horizontal") === "horizontal" ? "vertical" : "horizontal";
  const state: ToolbarSeparatorState = { orientation };
  const kit: Record<string, unknown> = {
    role: "separator",
    "aria-orientation": orientation,
    "data-orientation": orientation,
    "data-slot": "toolbar-separator",
    className: resolveClassName(className, state),
    style,
    ...(ref === undefined ? {} : { ref }),
  };
  return renderElement(
    "div",
    {
      ...mergeProps(kit, rest),
      ...(children === undefined ? {} : { children }),
    } as never,
    render as never,
    state,
  );
}
ToolbarSeparator.displayName = "ToolbarSeparator";

/** A controller for a `Toolbar`: its api, once the toolbar is mounted. */
export function createToolbarController(): Controller<ToolbarApi> {
  return createController<ToolbarApi>();
}

export type { ToolbarOrientation } from "./toolbar-context";
