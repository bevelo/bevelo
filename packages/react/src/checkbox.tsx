/**
 * @stable
 */
import {
  createContext,
  createElement,
  Fragment,
  useContext,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import { checkboxPrimitive } from "@bevelo/core";
import type { ChangeDetails, CheckboxChangeReason, Child } from "@bevelo/core";
import { useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { CheckboxGroupScopeContext } from "./checkbox-group-context";
import { FieldContext } from "./field-context";
import * as CheckboxParts from "./checkbox-parts";
import { renderMarkContent as markContent } from "./describe";
import { usePart, usePrimitive } from "./headless";
import { useMarkPresence } from "./mark-presence";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

// The headless path: the primitive owns the state, the shapes, the attributes and
// the keyboard grammar; React owns every element.
//
// The primitive exposes the component's two shapes as parts, because a kernel
// slot's tag is static:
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
// `render`, `id`, `ref`, `form`, `className`/`style` and `data-*`/`aria-*` land
// on the control — the interactive element `id` and `aria-*` describe.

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

export type CheckedState = boolean | "indeterminate";

/** The controller a `Checkbox` accepts. */
export interface CheckboxControllerApi {
  /** Checks or unchecks it, or clears the mixed state. Returns whether the press was applied. */
  toggle(details?: { readonly event?: Event | undefined }): boolean;
  /** The current state, including the mixed one. */
  getChecked(): CheckedState;
  /** Sets the checked state, as a user would. */
  setChecked(
    checked: CheckedState,
    details?: { readonly event?: Event | undefined },
  ): boolean;
  /** Moves focus to the control. */
  focus(): void;
}

export type CheckboxProps = {
  checked?: CheckedState;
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
  /** Associates the native input with a form it is not inside. */
  form?: string;
  label?: string;
  /** Render `button[role=checkbox]` instead of the native input. */
  renderAsButton?: boolean;
  /** Imperative controller handle, for a host that drives the checkbox from outside. */
  controller?: Controller<CheckboxControllerApi> | undefined;
  /** Reports the next checked state and why. `details.cancel()` keeps the current one. */
  onChange?: (checked: boolean, details: ChangeDetails<CheckboxChangeReason>) => void;
  /**
   * Custom content for the drawn mark. React nodes render as they are; a
   * `Child[]` (the description list a `@bevelo/icons` icon returns) is converted
   * to elements.
   */
  indicator?: ReactNode | readonly Child[];
  /** The mark, usually a `CheckboxIndicator`. Present children replace the default mark. */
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
const CheckboxCompoundContext = /* @__PURE__ */ createContext<CheckboxHandle | null>(null);

const noop = (): void => {};

export function Checkbox(props: CheckboxProps): ReactNode {
  const {
    checked,
    defaultChecked,
    indeterminate = false,
    disabled = false,
    readOnly = false,
    invalid = false,
    required = false,
    name,
    value = "",
    parent = false,
    form,
    label = "",
    renderAsButton = false,
    controller,
    onChange,
    indicator,
    children,
    className,
    style,
    render,
    ...element
  } = props;

  const groupScope = useContext(CheckboxGroupScopeContext);
  // A checkbox that is a field's control takes the field's control id, so the
  // field's label names it and a click on the label toggles it.
  const field = useContext(FieldContext);
  const fieldId = groupScope === null && field !== null && element.id === undefined ? field.api.controlId() : undefined;
  const fieldInvalid = groupScope === null && field?.instance.get().invalid === true;
  // A checkbox that is a field's control is described by the field's description and errors.
  const fieldDescribedBy = groupScope === null && field !== null ? field.api.describedBy() || undefined : undefined;
  const inGroup = groupScope !== null && (parent || value !== "");
  // A required group needs one box checked: each box that submits is required
  // until one is, so the browser blocks the submit and focuses the first one.
  // The parent box submits nothing, so it never blocks.
  const groupRequired = groupScope !== null && groupScope.required && !groupScope.hasChecked && !parent && value !== "";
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
    ? (_checked: boolean, details: ChangeDetails<CheckboxChangeReason>) => {
        if (parent) groupScope.toggleAll(details);
        else groupScope.toggleValue(value, details);
      }
    : onChange;

  const handle = usePrimitive(checkboxPrimitive, {
    ...(effectiveChecked === undefined ? {} : { checked: effectiveChecked }),
    ...(defaultChecked === undefined ? {} : { defaultChecked }),
    indeterminate: effectiveIndeterminate,
    disabled: effectiveDisabled,
    readOnly,
    invalid: invalid || fieldInvalid,
    required: required || groupRequired,
    // The parent box stands for the others and submits nothing itself.
    name: name ?? (inGroup && !parent ? groupScope.name : undefined) ?? "",
    value,
    ...(form === undefined ? {} : { form }),
    label,
    renderAsButton,
    indicator: indicator !== undefined,
    ...(effectiveOnChange === undefined ? {} : { onChange: effectiveOnChange }),
  });
  useControllerAttach(controller, {
    toggle: (details) => {
      handle.api.toggle(details?.event);
      return true;
    },
    getChecked: () => (handle.api.getIndeterminate() ? "indeterminate" : handle.api.getChecked()),
    setChecked: (checked, details) => {
      handle.api.setChecked(checked === true, details?.event);
      return true;
    },
    focus: () => {},
  } satisfies CheckboxControllerApi);

  // The raw state, not `handle.state`: the root part exists only in the native
  // shape, and the shape flags have to be readable in both.
  const state = handle.instance.get();
  const asButton = state.asButton === true;
  const ownMark = children !== undefined;

  // Every part is read unconditionally; a part the shape excludes renders null.
  const mark = indicator === undefined ? undefined : markContent(indicator);
  const markElement = usePart<CheckboxPartState>(
    handle,
    "indicator",
    mark === undefined ? {} : { children: mark },
  );

  const inputElement = usePart<{ checked: boolean; indeterminate: boolean }>(
    handle,
    "input",
    {
      // The live value; `defaultChecked` below is the primitive's attribute
      // translation, which React would treat as initial state only.
      checked: state.checked === true,
      ...(fieldId === undefined || asButton ? {} : { id: fieldId }),
      ...(!asButton && fieldDescribedBy !== undefined ? { "aria-describedby": fieldDescribedBy } : {}),
      ...(asButton && fieldId !== undefined
        ? {
            // The field shows the problem, and the primitive focuses the button.
            onInvalid: (event: { preventDefault(): void }) => event.preventDefault(),
          }
        : {}),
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

  const ownContent =
    typeof children === "function"
      ? (children as (state: CheckboxPartState) => ReactNode)(state as unknown as CheckboxPartState)
      : children;
  const markSlot = ownMark ? ownContent : markElement;
  const controlContent = asButton ? markSlot : createElement(Fragment, null, inputElement, markSlot);

  const box = usePart<CheckboxPartState>(
    handle,
    asButton ? "control" : "root",
    {
      ...(fieldId === undefined || !asButton ? {} : { id: fieldId }),
      ...(fieldDescribedBy === undefined || !asButton ? {} : { "aria-describedby": fieldDescribedBy }),
      ...element,
      className,
      style,
      children: controlContent,
    },
    render,
  );
  // The button shape's form input sits beside the button, which cannot hold it.
  const control = asButton ? createElement(Fragment, null, box, inputElement) : box;

  // The row: the convenience shape. `label` and `label-text` are `when`-gated in
  // the primitive, so they render nothing in the bare-control shape.
  const text = usePart<{ label: string }>(handle, "label-text", { children: label });
  const row = usePart<CheckboxPartState>(handle, "label", {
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
    /** Keeps the mark in the page while unchecked. Without it, the mark mounts when checked and unmounts after its exit. */
    readonly keepMounted?: boolean;
  },
): ReactNode {
  const handle = useContext(CheckboxCompoundContext);
  if (handle === null) {
    const { keepMounted: _keepMounted, ...partProps } = props;
    return CheckboxParts.CheckboxIndicatorPart(partProps);
  }
  return createElement(BoundCheckboxIndicator, { ...props, handle });
}

function BoundCheckboxIndicator(
  props: Parameters<typeof CheckboxIndicator>[0] & { readonly handle: CheckboxHandle },
): ReactNode {
  const { handle, render, children, keepMounted = false, ...rest } = props;
  const state = handle.instance.get() as { checked?: boolean; indeterminate?: boolean };
  const presence = useMarkPresence(state.checked === true || state.indeterminate === true, keepMounted);
  const mark = usePart<CheckboxPartState>(
    handle,
    "indicator",
    {
      ...rest,
      ref: presence.ref,
      ...(presence.exiting ? { "data-ending-style": "" } : {}),
      ...(state.checked === true ? {} : { "data-unchecked": "" }),
      ...(children === undefined ? {} : { children }),
    },
    render,
  );
  return presence.mounted ? mark : null;
}

export { CheckboxGroup, type CheckboxGroupProps } from "./checkbox-group";

// The compatibility names for this entry.
export * from "./compat/checkbox";
