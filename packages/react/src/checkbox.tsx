/**
 * @stable
 */
import {
  createContext,
  createElement,
  Fragment,
  isValidElement,
  useContext,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import { checkboxPrimitive, isDescriptionList } from "@bevelo/core";
import type { Child, Description } from "@bevelo/core";
import { CheckboxGroupScopeContext } from "./checkbox-group-context";
import * as CheckboxParts from "./checkbox-parts";
import { descriptionNode } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

// The headless path: the primitive owns the state, the shapes, the attributes and
// the keyboard grammar; React owns every element.
//
// The primitive exposes the two shapes the component has always had as parts,
// because a kernel slot's tag is static:
//
// - `root`   the native box (`span[data-slot="checkbox"]`) around the input and
//            the mark — the default shape;
// - `control` the button box (`button[role="checkbox"]`) a host asks for with
//            `renderAsButton`;
// - `input`  the native input, the element the browser actually toggles;
// - `indicator` the drawn mark;
// - `label` / `label-text` the row and its words when `label` is given.
//
// React's part here is the controlled-input spelling. The kernel writes a
// `checked` attribute, which React reads as *initial* state (`defaultChecked`),
// so the wrapper drops that translation and binds the live value; and because
// `indeterminate` is a DOM property with no attribute at all, the wrapper writes
// it on the node after every render.
//
// Props this wrapper gained when it moved to the primitive: `render`, `id`,
// `ref`, `form`, `className`/`style` and `data-*`/`aria-*`. They land on the
// control — the interactive element `id` and `aria-*` describe.

/** The box's part state, as a render function sees it. */
interface CheckboxPartState {
  readonly checked: boolean;
  readonly indeterminate: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly invalid: boolean;
  readonly required: boolean;
  readonly state: "checked" | "unchecked" | "indeterminate";
}

export type CheckboxProps = {
  checked?: boolean | "indeterminate";
  defaultChecked?: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  required?: boolean;
  name?: string;
  value?: string;
  /** Marks this box as the parent select-all toggle inside a CheckboxGroup. */
  parent?: boolean;
  /** Optional controller prop. */
  controller?: unknown;
  /** Associates the native input with a form it is not inside. */
  form?: string;
  label?: string;
  /** Render `button[role=checkbox]` instead of the native input. */
  renderAsButton?: boolean;
  onChange?: (checked: boolean) => void;
  onCheckedChange?: (checked: boolean) => void;
  /**
   * Custom content for the drawn mark. React nodes render as they are; a
   * `Child[]` (the description list a `@bevelo/icons` icon returns) is converted
   * the way the view-based component rendered it.
   */
  indicator?: ReactNode | readonly Child[];
  children?: ReactNode;
  id?: string;
  className?: string;
  style?: CSSProperties;
  /** Replace the control's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<CheckboxPartState>, CheckboxPartState>;
  /** The control element (the box, or the button in the button shape). */
  ref?: Ref<HTMLElement>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type CheckboxHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;
const CheckboxCompoundContext = createContext<CheckboxHandle | null>(null);

function hasCompoundIndicator(node: ReactNode): boolean {
  if (
    node === null ||
    node === undefined ||
    typeof node === "boolean" ||
    typeof node === "string" ||
    typeof node === "number"
  ) {
    return false;
  }
  if (Array.isArray(node)) {
    return node.some((item) => hasCompoundIndicator(item as ReactNode));
  }
  if (!isValidElement(node)) {
    return false;
  }
  if (node.type === CheckboxIndicator || node.type === CheckboxParts.CheckboxIndicator) {
    return true;
  }
  const nested = (node.props as { readonly children?: ReactNode } | null)?.children;
  return nested !== undefined && hasCompoundIndicator(nested);
}

const noop = (): void => {};

/** The mark's content: React nodes as they are, descriptions converted. */
function markContent(indicator: ReactNode | readonly Child[]): ReactNode {
  if (!isDescriptionList(indicator)) {
    return indicator as ReactNode;
  }
  return indicator.map((child, index) =>
    typeof child === "string" || typeof child === "number"
      ? child
      : descriptionNode(child as Description, index),
  );
}

export function Checkbox(props: CheckboxProps): ReactNode {
  const {
    checked,
    defaultChecked,
    indeterminate = false,
    disabled = false,
    readOnly = false,
    invalid = false,
    required = false,
    name = "",
    value = "",
    parent = false,
    controller: _controller,
    form,
    label = "",
    renderAsButton = false,
    onChange,
    onCheckedChange,
    indicator,
    children,
    className,
    style,
    render,
    ...element
  } = props;

  const groupScope = useContext(CheckboxGroupScopeContext);
  const inGroup = groupScope !== null && (parent || value !== "");
  const effectiveChecked = inGroup
    ? parent
      ? groupScope.isParentChecked()
      : groupScope.isChecked(value)
    : checked === "indeterminate"
      ? false
      : checked;
  const effectiveIndeterminate = inGroup
    ? parent && groupScope.isParentIndeterminate()
    : indeterminate || checked === "indeterminate";
  const effectiveDisabled = disabled || (inGroup && groupScope.disabled);
  const effectiveOnChange = inGroup
    ? () => {
        if (parent) groupScope.toggleAll();
        else groupScope.toggleValue(value);
      }
    : onChange;

  const handle = usePrimitive(checkboxPrimitive, {
    ...(effectiveChecked === undefined ? {} : { checked: effectiveChecked }),
    ...(defaultChecked === undefined ? {} : { defaultChecked }),
    indeterminate: effectiveIndeterminate,
    disabled: effectiveDisabled,
    readOnly,
    invalid,
    required,
    name,
    value,
    ...(form === undefined ? {} : { form }),
    label,
    renderAsButton,
    indicator: indicator !== undefined,
    // Both names go in; the kernel folds the alias onto the canonical one.
    ...(effectiveOnChange === undefined ? {} : { onChange: effectiveOnChange }),
    ...(inGroup || onCheckedChange === undefined ? {} : { onCheckedChange }),
  });

  // The raw state, not `handle.state`: the root part exists only in the native
  // shape, and the shape flags have to be readable in both.
  const state = handle.instance.get();
  const asButton = state.asButton === true;
  const compoundIndicator = hasCompoundIndicator(children);

  // Every part is read unconditionally; a part the shape excludes renders null.
  const mark = indicator === undefined ? undefined : markContent(indicator);
  const markElement = usePart<CheckboxPartState>(
    handle as never,
    "indicator",
    mark === undefined ? {} : { children: mark },
  );

  const inputElement = usePart<{ checked: boolean; indeterminate: boolean }>(
    handle as never,
    "input",
    {
      // The live value; `defaultChecked` below is the primitive's attribute
      // translation, which React would treat as initial state only.
      checked: state.checked === true,
      // React's controlled-field contract: a `checked` prop with no change
      // handler is a read-only field and warns. The primitive's own change
      // listener is attached natively (the adapter's event table has no
      // `change`), so this one only gives React something to restore from.
      onChange: noop,
    },
    (partProps) => {
      const { defaultChecked: _initial, ...rest } = partProps as Record<string, unknown>;
      return createElement("input", rest);
    },
  );

  const extraChild = !compoundIndicator && children !== undefined ? children : null;
  const controlContent = asButton
    ? compoundIndicator
      ? children
      : markElement
    : createElement(Fragment, null, inputElement, compoundIndicator ? children : markElement, extraChild);

  const control = usePart<CheckboxPartState>(
    handle as never,
    asButton ? "control" : "root",
    {
      ...element,
      className,
      style,
      children: controlContent,
    },
    render,
  );

  // The row: the convenience shape. `label` and `label-text` are `when`-gated in
  // the primitive, so they render nothing in the bare-control shape.
  const text = usePart<{ label: string }>(handle as never, "label-text", { children: label });
  const row = usePart<CheckboxPartState>(handle as never, "label", {
    children: createElement(Fragment, null, control, text),
  });
  return createElement(
    CheckboxCompoundContext.Provider,
    { value: handle as unknown as CheckboxHandle },
    state.labelled === true ? row : control,
  );
}

export function CheckboxIndicator(
  props: ComponentPropsWithoutRef<"span"> & {
    readonly render?: RenderProp<PartElementProps<CheckboxPartState>, CheckboxPartState>;
  },
): ReactNode {
  const handle = useContext(CheckboxCompoundContext);
  if (handle === null) {
    return CheckboxParts.CheckboxIndicator(props as never);
  }
  const { render, children, ...rest } = props;
  return usePart<CheckboxPartState>(
    handle as never,
    "indicator",
    children === undefined ? rest : { ...rest, children },
    render,
  );
}

export { CheckboxRoot } from "./checkbox-parts";
export type { CheckboxRootProps } from "./checkbox-parts";
export { CheckboxGroup, type CheckboxGroupProps } from "./checkbox-group";
