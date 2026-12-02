/**
 * @stable
 */
import {
  Fragment,
  createContext,
  createElement,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { radioPrimitive } from "@bevelo/core/primitives/radio";
import type {
  PrimitiveRadioApi,
  PrimitiveRadioItem,
  PrimitiveRadioOptions,
  PrimitiveRadioState,
} from "@bevelo/core/primitives/radio";
import type { Child } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { renderElement } from "./primitive";
import type { PartElementProps, PartHostProps, PrimitiveState, RenderProp } from "./primitive";
import * as RadioParts from "./radio-parts";
import { nodeText } from "./compound-helpers";
import { useAnnounce, usePresence } from "./compound-registry";

// The headless path for a radio group.
//
// The primitive owns the selection, the roving tab stop and the movement model
// (arrows move and select, Home/End move focus only, Space selects the tab stop).
// It writes the tabindex on every control itself, so the roving engine and the
// renderer cannot disagree.
//
// What stays here is the DOM the kernel cannot have: after the primitive has
// moved its `focus` value, this wrapper focuses the control whose `data-value`
// matches. It also converts the host's description lists (a `@bevelo/icons`
// indicator, an item's icon) and binds the hidden form carriers' `checked` live,
// because React reads `checked` as initial state.

/**
 * `onChange` is the canonical schema name; the kit's older `onValueChange` still
 * works as an alias. The kernel folds the alias, so a host writes either name and
 * gets one call per gesture.
 */
// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

export type RadioGroupApi = PrimitiveRadioApi & {
  setValue(value: string | null): void;
};

export type RadioProps = {
  /** Controlled selection. Left out, the group keeps its own. */
  value?: string | null | undefined;
  /** The selection an uncontrolled group starts with. */
  defaultValue?: string;
  disabled?: boolean;
  /** Refuses every selection change while leaving focus movement intact. */
  readOnly?: boolean;
  /** Marks the group invalid for stylesheets and assistive technology. */
  invalid?: boolean;
  orientation?: "horizontal" | "vertical";
  /** Whether the arrows wrap at the ends or stop there. */
  loop?: boolean;
  /** Accessible name of the group. */
  label?: string;
  /**
   * Custom content for the drawn mark, replacing the shape the stylesheet draws
   * for every radio. A `Child[]` (the description list an icon returns) is
   * converted the way the view-based component rendered it.
   */
  indicator?: readonly Child[];
  /** The radios, in order. */
  items?: readonly PrimitiveRadioItem[];
  /** Compound `<Radio value="...">` children when used as RadioGroup. */
  children?: ReactNode;
  /** Form field name; when present each radio renders a hidden radio input. */
  name?: string;
  /** Id of a form the hidden radios join when the group is not inside it. */
  form?: string;
  controller?: Controller<RadioGroupApi> | undefined;
  onChange?: ((value: string) => void) | undefined;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: ((value: string) => void) | undefined;
  /** Replace the group element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The group element. */
  ref?: Ref<HTMLElement> | { current: HTMLElement | null } | null;
  id?: string;
  className?: string;
  style?: CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type RadioHandle = HeadlessHandle<PrimitiveRadioOptions, PrimitiveRadioState, PrimitiveRadioApi>;

const useIsomorphicLayoutEffect =
  typeof document === "undefined" ? useEffect : useLayoutEffect;

const noop = (): void => {};

/** The primitive options for a props object, controlled names only when given. */
function radioOptions(props: RadioProps, indicator: boolean): Partial<PrimitiveRadioOptions> {
  return {
    defaultValue: props.defaultValue ?? "",
    disabled: props.disabled === true,
    readOnly: props.readOnly === true,
    invalid: props.invalid === true,
    orientation: props.orientation ?? "vertical",
    loop: props.loop !== false,
    label: props.label ?? "",
    indicator,
    items: props.items ?? EMPTY_ITEMS,
    name: props.name ?? "",
    ...(props.value === undefined ? {} : { value: props.value ?? "" }),
    ...(props.onChange === undefined ? {} : { onChange: props.onChange }),
    ...(props.onValueChange === undefined ? {} : { onValueChange: props.onValueChange }),
  };
}

/** One radio: the row, its control, the mark and the two text slots. */
function RadioRow(props: {
  readonly handle: RadioHandle;
  readonly index: number;
  readonly item: PrimitiveRadioItem;
  readonly indicator: ReactNode | undefined;
}): ReactNode {
  const { handle, index, item, indicator } = props;
  const address = { index };
  const mark = usePart(
    handle,
    "indicator",
    indicator === undefined ? {} : { children: indicator },
    undefined,
    address,
  );
  const control = usePart(handle, "radio", { children: mark }, undefined, address);
  // Every hook is called unconditionally: the slots are `when`-gated in the
  // primitive, and a value that appears later must not change the hook order.
  const icon = usePart(
    handle,
    "icon",
    item.icon === undefined || item.icon.length === 0
      ? {}
      : { children: descriptionNodes(item.icon) },
    undefined,
    address,
  );
  const text = usePart(handle, "label-text", { children: item.label }, undefined, address);
  const description = usePart(
    handle,
    "description",
    item.description === undefined || item.description === ""
      ? {}
      : { children: item.description },
    undefined,
    address,
  );
  return usePart(
    handle,
    "label",
    {
      // Every slot is always in the child list (null when unused), so the item
      // patches positionally: an icon or description appearing never re-creates
      // the radio and never loses focus.
      children: createElement(Fragment, null, control, icon, text, description),
    },
    undefined,
    address,
  );
}

/** One hidden form carrier, with `checked` bound live for React. */
function RadioInput(props: {
  readonly handle: RadioHandle;
  readonly index: number;
  readonly form: string | undefined;
}): ReactNode {
  return usePart<{ checked: boolean }>(
    props.handle,
    "input",
    props.form === undefined ? {} : { form: props.form },
    (partProps, partState) => {
      // React treats `checked` as live state and the kernel's attribute as
      // initial state, so the translated `defaultChecked` is dropped and the
      // live value bound. A hidden field needs a change handler to be
      // controlled, and this one has nothing to do.
      const { defaultChecked: _initial, ...rest } = partProps as Record<string, unknown>;
      return createElement("input", {
        ...rest,
        checked: partState.checked === true,
        onChange: noop,
      });
    },
    { index: props.index },
  );
}

interface RadioGroupScope {
  readonly handle: RadioHandle;
  readonly indexByValue: Map<string, number>;
  readonly itemCount: number;
  readonly registerItem: (item: PrimitiveRadioItem) => () => void;
  readonly selectValue: (value: string) => void;
}
const RadioGroupContext = createContext<RadioGroupScope | null>(null);
interface RadioItemIndicatorScope {
  readonly handle: RadioHandle;
  readonly index: number;
  /** A `RadioIndicator` anywhere inside the radio claims the mark, hiding the default one. */
  readonly claim: () => () => void;
}
const RadioItemIndicatorContext = createContext<RadioItemIndicatorScope | null>(null);

function itemsEqual(a: readonly PrimitiveRadioItem[], b: readonly PrimitiveRadioItem[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (
      left === undefined ||
      right === undefined ||
      left.value !== right.value ||
      left.label !== right.label ||
      left.disabled !== right.disabled
    ) {
      return false;
    }
  }
  return true;
}

function collectRadioItems(node: ReactNode, out: PrimitiveRadioItem[] = []): PrimitiveRadioItem[] {
  if (Array.isArray(node)) {
    for (const c of node) collectRadioItems(c as ReactNode, out);
    return out;
  }
  if (!isValidElement(node)) return out;
  const el = node as ReactElement<Record<string, unknown>>;
  if (el.type === Fragment) {
    collectRadioItems(el.props["children"] as ReactNode, out);
    return out;
  }
  if (el.type === Radio) {
    const val = typeof el.props["value"] === "string" ? el.props["value"] : String(out.length);
    out.push({
      value: val,
      label: nodeText(el.props["children"] as ReactNode) || val,
      ...(el.props["disabled"] === true ? { disabled: true } : {}),
    });
    return out;
  }
  if (el.props["children"] !== undefined) {
    collectRadioItems(el.props["children"] as ReactNode, out);
  }
  return out;
}

export type RadioGroupProps = RadioProps;

/** Compound or data-driven radio group container. */
export function RadioGroup(props: RadioProps): ReactElement {
  const {
    value: _value,
    defaultValue: _defaultValue,
    disabled = false,
    readOnly: _readOnly,
    invalid: _invalid,
    orientation: _orientation,
    loop: _loop,
    label: _label,
    indicator = [],
    items: itemsProp,
    children,
    name: _name,
    form,
    onChange: _onChange,
    onValueChange: _onValueChange,
    controller,
    render,
    ref: hostRef,
    ...element
  } = props;

  const isCompound = itemsProp === undefined && children !== undefined;
  const collected = useMemo(
    () => (itemsProp !== undefined ? itemsProp : collectRadioItems(children)),
    [itemsProp, children],
  );
  const registryRef = useRef<Map<string, PrimitiveRadioItem>>(new Map());
  const [registered, setRegistered] = useState<readonly PrimitiveRadioItem[]>(EMPTY_ITEMS);

  const registerItem = useCallback((item: PrimitiveRadioItem) => {
    const prev = registryRef.current.get(item.value);
    if (
      prev === undefined ||
      prev.label !== item.label ||
      prev.disabled !== item.disabled
    ) {
      registryRef.current.set(item.value, item);
      const next = [...registryRef.current.values()];
      setRegistered((cur) => (itemsEqual(cur, next) ? cur : next));
    }
    return () => {
      if (registryRef.current.delete(item.value)) {
        const next = [...registryRef.current.values()];
        setRegistered((cur) => (itemsEqual(cur, next) ? cur : next));
      }
    };
  }, []);

  const items = useMemo(() => {
    if (itemsProp !== undefined) return itemsProp;
    if (registered.length === 0) return collected;
    if (collected.length >= registered.length) return collected;
    return registered;
  }, [itemsProp, collected, registered]);

  const indexByValue = useMemo(() => {
    const map = new Map<string, number>();
    items.forEach((it, idx) => map.set(it.value, idx));
    return map;
  }, [items]);

  const handle = usePrimitive(
    radioPrimitive,
    radioOptions({ ...props, items }, isCompound || indicator.length > 0),
  );
  const kernel = handle.api as PrimitiveRadioApi;
  const controllerApi = useMemo<RadioGroupApi>(
    () => ({
      ...kernel,
      setValue: (next) => kernel.select(next ?? ""),
    }),
    [kernel],
  );
  useControllerAttach(controller as Controller<RadioGroupApi> | undefined, controllerApi);
  const typedHandle = handle as unknown as RadioHandle;

  const selectValue = useCallback(
    (val: string) => {
      typedHandle.api.select(val);
    },
    [typedHandle],
  );

  const content = indicator.length > 0 ? descriptionNodes(indicator) : undefined;
  const body = isCompound
    ? createElement(
        RadioGroupContext.Provider,
        {
          value: {
            handle: typedHandle,
            indexByValue,
            itemCount: items.length,
            registerItem,
            selectValue,
          },
        },
        children,
      )
    : items.map((item, index) =>
        createElement(RadioRow, {
          key: item.value,
          handle: typedHandle,
          index,
          item,
          indicator: content,
        }),
      );
  const inputs = items.map((item, index) =>
    createElement(RadioInput, {
      key: "input:" + item.value,
      handle: typedHandle,
      index,
      form,
    }),
  );

  return usePart(
    handle,
    "root",
    {
      ...element,
      ...(hostRef === undefined ? {} : { ref: hostRef }),
      children: createElement(Fragment, null, body, ...inputs),
    },
    render as never,
  ) as ReactElement;
}
RadioGroup.displayName = "RadioGroup";

function RadioItemInGroup(props: {
  readonly scope: RadioGroupScope;
  readonly value: string;
  readonly disabled?: boolean | undefined;
  readonly children?: ReactNode;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly render?: RadioProps["render"];
  readonly [key: string]: unknown;
}): ReactElement {
  const { scope, value, disabled = false, children, render, onClick, ref: hostRef, ...rest } = props;
  const textLabel = nodeText(children) || value;

  useIsomorphicLayoutEffect(
    () =>
      scope.registerItem({
        value,
        label: textLabel,
        ...(disabled ? { disabled: true } : {}),
      }),
    [scope.registerItem, value, textLabel, disabled],
  );

  const nodeRef = useRef<HTMLElement | null>(null);
  const assignRef = useCallback(
    (node: HTMLElement | null) => {
      nodeRef.current = node;
      if (typeof hostRef === "function") {
        (hostRef as (el: HTMLElement | null) => void)(node);
      } else if (hostRef !== undefined && hostRef !== null && "current" in (hostRef as object)) {
        (hostRef as { current: HTMLElement | null }).current = node;
      }
    },
    [hostRef],
  );

  useEffect(() => {
    const node = nodeRef.current;
    const parentLabel = node?.closest("label");
    if (!parentLabel) return;
    const onLabelClick = (event: MouseEvent) => {
      if (event.target instanceof Node && node?.contains(event.target)) {
        return;
      }
      if (!disabled) {
        scope.selectValue(value);
      }
    };
    parentLabel.addEventListener("click", onLabelClick);
    return () => parentLabel.removeEventListener("click", onLabelClick);
  }, [disabled, scope, value]);

  const index = scope.indexByValue.get(value) ?? -1;
  const partIndex = index >= 0 ? index : scope.itemCount;
  const address = { index: partIndex };
  // A direct `RadioIndicator` child is seen on the first render, so server markup
  // carries only that mark; one nested in another component claims the mark
  // through context once it mounts.
  const { present: claimed, announce: claim } = usePresence();
  const ownsMark = claimed || hasDirectIndicator(children);
  const defaultIndicator = usePart(scope.handle, "indicator", {}, undefined, address);
  const indicatorScope = useMemo(
    () => ({ handle: scope.handle, index, claim }),
    [scope.handle, index, claim],
  );
  const inner =
    index < 0
      ? null
      : createElement(
          RadioItemIndicatorContext.Provider,
          { value: indicatorScope },
          ownsMark ? children : createElement(Fragment, null, defaultIndicator, children),
        );

  const radioPart = usePart(
    scope.handle,
    "radio",
    {
      ...rest,
      ref: assignRef,
      onClick: (event: React.MouseEvent<HTMLElement>) => {
        if (typeof onClick === "function") {
          (onClick as (e: React.MouseEvent<HTMLElement>) => void)(event);
        }
        if (!event.defaultPrevented && !disabled) {
          scope.selectValue(value);
        }
      },
      ...(inner !== null ? { children: inner } : {}),
    },
    render as never,
    address,
  );
  return radioPart as ReactElement;
}

export function Radio(props: RadioProps): ReactElement {
  const scope = useContext(RadioGroupContext);
  if (scope !== null && props.items === undefined) {
    return createElement(RadioItemInGroup, {
      ...props,
      scope,
      value: props.value ?? "",
    });
  }
  return createElement(RadioGroup, props);
}

Radio.displayName = "radio";

function hasDirectIndicator(children: ReactNode): boolean {
  return isValidElement(children)
    ? children.type === RadioIndicator
    : Array.isArray(children) && children.some((c) => isValidElement(c) && c.type === RadioIndicator);
}

export function RadioIndicator(
  props: PartHostProps<PrimitiveState> & { keepMounted?: boolean | undefined },
): ReactNode {
  const ctx = useContext(RadioItemIndicatorContext);
  useAnnounce(ctx?.claim);
  if (ctx === null) {
    return RadioParts.RadioIndicator(props as never);
  }
  const { render, keepMounted = false, children, ...rest } = props;
  return usePart<{ checked: boolean; state: string }>(
    ctx.handle,
    "indicator",
    {
      ...rest,
      children,
    },
    (partProps, state) => {
      if (!keepMounted && !state.checked) {
        return null;
      }
      const nextProps: Record<string, unknown> = {
        ...partProps,
        "data-checked": state.checked ? "" : undefined,
        "data-unchecked": state.checked ? undefined : "",
      };
      return renderElement("span", nextProps, render as never, state);
    },
    { index: ctx.index },
  );
}

/** Creates an imperative controller for a `RadioGroup`. */
export function createRadioGroupController<_Value = string>(): Controller<RadioGroupApi> {
  return createController<RadioGroupApi>();
}

