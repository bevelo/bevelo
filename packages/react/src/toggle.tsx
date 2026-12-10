/**
 * @stable
 */
import {
  createContext,
  createElement,
  useContext,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import { isDescriptionChild, togglePrimitive } from "@bevelo/core";
import type {
  ChangeDetails,
  Child,
  PrimitiveToggleOptions,
  ToggleChangeReason,
} from "@bevelo/core";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { OpaqueHeadlessHandle } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { OpaqueRenderProp, RenderProp } from "./primitive";
import { asItemIcon, iconNode, toggleGroupEntry, ToggleGroupScopeContext } from "./compound-helpers";
import { useCollectionItem } from "./compound-registry";
import { mergeRefs, useIsomorphicLayoutEffect } from "./primitive";
import type { ToggleGroupScope } from "./compound-helpers";
import { TOOLBAR_ITEM_ATTRIBUTE, useToolbarMembership } from "./toolbar-context";
import { ToggleIconPart as TogglePartsIcon } from "./toggle-parts";

/** The props a toggle takes. */
export type ToggleProps = {
  /** The host's value. A present value makes the toggle controlled. */
  pressed?: boolean;
  /** What is pressed when the host does not control it. */
  defaultPressed?: boolean;
  /** Refuses every press. */
  disabled?: boolean;
  /** The button's visible text, and its accessible name. */
  label?: string;
  /** An accessible name for an icon-only toggle. */
  ariaLabel?: string;
  /** Names the toggle from another element, for a label owned by the host. */
  labelledBy?: string;
  /**
   * An icon before the label: React content (a kit icon, an element) or the
   * description list the prop took before slots existed.
   */
  icon?: ReactNode | readonly Child[];
  /** Reports the next value; `details.cancel()` keeps the current one. */
  onChange?: (pressed: boolean, details: ChangeDetails<ToggleChangeReason>) => void;
  /** Optional item value when used inside a toggle group. */
  value?: string;
  id?: string;
  className?: string;
  style?: CSSProperties;
  render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  children?: ReactNode;
  /** The button element. */
  ref?: Ref<HTMLElement>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type ToggleHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;
const ToggleCompoundContext = createContext<ToggleHandle | null>(null);
const ToggleGroupItemContext = createContext<{ readonly handle: ToggleHandle; readonly index: number } | null>(null);

type ToggleIconProps = ComponentPropsWithoutRef<"span"> & {
  readonly render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/** The toggle icon part, working inside both `Toggle` and `ToggleRoot`. */
export function ToggleIcon(props: ToggleIconProps): ReactNode {
  const groupItem = useContext(ToggleGroupItemContext);
  const handle = useContext(ToggleCompoundContext);
  const { render, children, ...rest } = props;
  if (groupItem !== null) {
    return usePart(
      groupItem.handle,
      "icon",
      children === undefined ? rest : { ...rest, children },
      render,
      { index: groupItem.index },
    );
  }
  if (handle === null) {
    return createElement(TogglePartsIcon, { ...rest, children });
  }
  return usePart(
    handle,
    "icon",
    children === undefined ? rest : { ...rest, children },
    render,
  );
}

/** Whether a value is a description child rather than React content. */
/** Whether the toggle was given an icon at all. */
function hasIcon(icon: ToggleProps["icon"]): boolean {
  if (icon === undefined || icon === null || icon === false) {
    return false;
  }
  return Array.isArray(icon) ? icon.length > 0 : true;
}

/**
 * The icon as React content: description children are turned into elements (a
 * host that already builds Child[] keeps working), everything else is React's.
 */
function iconContent(icon: ToggleProps["icon"]): ReactNode {
  if (icon === undefined || icon === null || icon === false) {
    return undefined;
  }
  const list: readonly unknown[] = Array.isArray(icon) ? icon : [icon];
  if (!list.every(isDescriptionChild)) {
    return icon as ReactNode;
  }
  return descriptionNodes(list as readonly Child[]);
}

function ToggleInGroup(props: {
  readonly scope: ToggleGroupScope;
  readonly toggleProps: ToggleProps;
}): ReactNode {
  const { scope, toggleProps } = props;
  const { value = "", ariaLabel, render, children, ref, ...element } = toggleProps;
  const itemRef = useCollectionItem(scope.register, toggleGroupEntry(toggleProps, value));
  // A toggle group inside a toolbar is no tab stop of its own: each of its
  // buttons is one of the toolbar's controls, which the toolbar's roving engine
  // finds in document order.
  const toolbar = useToolbarMembership();
  const toolbarRefresh = toolbar?.refresh;
  useIsomorphicLayoutEffect(() => {
    toolbarRefresh?.();
    return toolbarRefresh;
  }, [toolbarRefresh]);
  const found = scope.indexByValue.get(value);
  // A toggle inside a host component has no index until its registration
  // lands; a hidden marker holds its place in document order meanwhile.
  if (found === undefined) return createElement("span", { ref: itemRef, hidden: true });
  const index = found;
  const resolvedAriaLabel =
    ariaLabel ?? (typeof element["aria-label"] === "string" ? element["aria-label"] : undefined);
  const {
    defaultPressed: _defaultPressed,
    pressed: _pressed,
    disabled: _disabled,
    label: _label,
    labelledBy: _labelledBy,
    icon: _icon,
    onChange: _onChange,
    ...attributes
  } = element;
  const partProps = {
    ...(iconNode(children) === undefined ? {} : { "data-has-icon": "" }),
    ...attributes,
    ...(resolvedAriaLabel === undefined ? {} : { "aria-label": resolvedAriaLabel }),
    ...(toolbar === null ? {} : { [TOOLBAR_ITEM_ATTRIBUTE]: "" }),
    ref: ref === undefined ? itemRef : mergeRefs(itemRef, ref),
    ...(children === undefined ? {} : { children }),
  };
  const node = createElement(GroupTogglePart, { handle: scope.handle, index, host: partProps, render });
  return createElement(
    ToggleGroupItemContext.Provider,
    { value: { handle: scope.handle, index } },
    node,
  );
}

/** A grouped toggle's part as its own component, so a toggle with no index yet calls no part hooks. */
function GroupTogglePart(props: {
  readonly handle: OpaqueHeadlessHandle;
  readonly index: number;
  readonly host: Record<string, unknown>;
  readonly render?: OpaqueRenderProp | undefined;
}): ReactNode {
  return usePart(props.handle, "toggle", props.host, props.render, { index: props.index });
}

/**
 * A button that stays pressed, for a formatting or view mode that applies
 * immediately. It is a native button with `aria-pressed`, so it needs no key
 * handling of its own: Enter and Space already produce the click.
 *
 * The icon is decoration when a label names the button, and its own content is
 * the name when none does.
 */
export function Toggle(props: ToggleProps): ReactNode {
  const groupScope = useContext(ToggleGroupScopeContext);
  if (groupScope !== null && props.value !== undefined) {
    return createElement(ToggleInGroup, { scope: groupScope, toggleProps: props });
  }
  const {
    icon,
    label,
    pressed,
    defaultPressed,
    disabled,
    ariaLabel,
    labelledBy,
    onChange,
    value: _value,
    render,
    children,
    ref,
    ...element
  } = props;
  const resolvedAriaLabel =
    ariaLabel ?? (typeof element["aria-label"] === "string" ? element["aria-label"] : "");
  // A toggle in a toolbar is one of the toolbar's controls: the toolbar owns
  // its tab stop, a disabled group around it switches it off, and it stays
  // focusable while off so the arrows can still reach it.
  const toolbar = useToolbarMembership();
  const options: PrimitiveToggleOptions = {
    ...(pressed === undefined ? {} : { pressed }),
    ...(defaultPressed === undefined ? {} : { defaultPressed }),
    disabled: disabled === true || (toolbar?.disabled ?? false),
    focusableWhenDisabled: toolbar !== null,
    label: label ?? "",
    ariaLabel: resolvedAriaLabel,
    labelledBy: labelledBy ?? "",
    ...(onChange === undefined ? {} : { onChange }),
  };
  const handle = usePrimitive(togglePrimitive, options);
  const toolbarRefresh = toolbar?.refresh;
  useIsomorphicLayoutEffect(() => {
    toolbarRefresh?.();
    return toolbarRefresh;
  }, [toolbarRefresh]);
  const iconPart = usePart(handle, "icon", { children: iconContent(icon) });
  const content: ReactNode = (
    <>
      {hasIcon(icon) ? iconPart : null}
      {children !== undefined ? children : label ?? ""}
    </>
  );
  const root = usePart(
    handle,
    "root",
    {
      ...element,
      ...(toolbar === null ? {} : { [TOOLBAR_ITEM_ATTRIBUTE]: "" }),
      ref,
      children: content,
    },
    render,
  );
  return createElement(
    ToggleCompoundContext.Provider,
    { value: handle as unknown as ToggleHandle },
    root,
  );
}
Toggle.displayName = "toggle";

export {
  createToggleGroupController,
  ToggleGroup,
  type ToggleGroupApi,
  type ToggleGroupProps,
} from "./toggle-group";

// Decoration, kept out of an item's label: see `asDecoration`.
asItemIcon(ToggleIcon);
