/**
 * @stable
 */
import { createElement, Fragment, type CSSProperties, type ReactNode, type Ref } from "react";
import { switchPrimitive } from "@ui-kit/core";
import type { Child, Description } from "@ui-kit/core";
import { descriptionNode } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

// `switch` is a reserved word in core, so the primitive is exported as
// switchPrimitive. This wrapper is the headless path: the primitive decides the
// state, the attributes and the listeners; React owns every element.
//
// What the primitive owns, and why this file is short:
//
// - the control (`root`): `button[role=switch]`, `aria-checked`, the tab stop,
//   the disabled/readonly/invalid hooks, the Space-only activation and the
//   suppressed Enter;
// - the label row (`label` + `label-text`) when `label` is given at creation —
//   `label[data-slot=label] > span[data-label] + control`, the shape the ported
//   stylesheet sizes the track for;
// - the mark (`thumb`), including the `data-thumb`/`data-indicator` hook that
//   tells a stylesheet which mark it is drawing;
// - the form value carrier (`input`): a hidden checkbox rendered inside the
//   control whenever `name` is set, because a `type=button` never submits.
//
// What stays here: the host's content for the mark, React's controlled-input
// spelling for the hidden carrier (the kernel writes `checked`, which React
// reads as initial state), and the host's own channels.
//
// Props this wrapper gained when it moved to the primitive: `render` (delegate
// the control's element), `id`/`ref` (onto the control), `form` (onto the form
// carrier), and `data-*`/`aria-*` (onto the control). The old container adapter
// dropped them.

/** The control's part state, as a render function sees it. */
interface SwitchPartState {
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly invalid: boolean;
  readonly labelled: boolean;
  readonly state: "on" | "off";
}

export type SwitchProps = {
  checked?: boolean;
  defaultChecked?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  label?: string;
  ariaLabel?: string;
  labelledBy?: string;
  name?: string;
  value?: string;
  /** Associates the form carrier with a form the switch is not inside. */
  form?: string;
  onChange?: (checked: boolean) => void;
  onCheckedChange?: (checked: boolean) => void;
  /**
   * Custom content for the moving mark; it replaces the drawn thumb. React nodes
   * render as they are; a `Child[]` (the description list a `@ui-kit/icons` icon
   * returns) is converted the way the view-based component rendered it.
   */
  indicator?: ReactNode | readonly Child[];
  id?: string;
  className?: string;
  style?: CSSProperties;
  /** Replace the control's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<SwitchPartState>, SwitchPartState>;
  /** The control element. */
  ref?: Ref<HTMLButtonElement>;
  /** Content for the mark, when `indicator` is not given. */
  children?: ReactNode;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const noop = (): void => {};

/** Whether this value is the description list the component used to take. */
function isDescriptionList(value: unknown): value is readonly Child[] {
  return (
    Array.isArray(value) &&
    value.every(
      (child) =>
        typeof child === "string" ||
        typeof child === "number" ||
        (child !== null &&
          typeof child === "object" &&
          "tag" in (child as Record<string, unknown>)),
    )
  );
}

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

export function Switch(props: SwitchProps): ReactNode {
  const {
    checked,
    defaultChecked,
    disabled = false,
    readOnly = false,
    invalid = false,
    label = "",
    ariaLabel = "",
    labelledBy = "",
    name = "",
    value = "",
    form,
    onChange,
    onCheckedChange,
    indicator,
    className,
    style,
    render,
    children,
    ...element
  } = props;

  const handle = usePrimitive(switchPrimitive, {
    ...(checked === undefined ? {} : { checked }),
    ...(defaultChecked === undefined ? {} : { defaultChecked }),
    disabled,
    readOnly,
    invalid,
    label,
    ariaLabel,
    labelledBy,
    name,
    value,
    ...(form === undefined ? {} : { form }),
    // A flag, not the content: the kernel has no children, so it only needs to
    // know which attribute hook the mark carries.
    indicator: indicator !== undefined,
    // Both names go in: the kernel folds an alias onto its canonical name and
    // calls it once, so the host's spelling reaches the same handler.
    ...(onChange === undefined ? {} : { onChange }),
    ...(onCheckedChange === undefined ? {} : { onCheckedChange }),
  });

  const state = handle.state as unknown as SwitchPartState;
  const labelled = state.labelled === true;

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // called conditionally, and a part the shape excludes simply renders null.
  const mark = indicator === undefined ? children : markContent(indicator);
  const thumb = usePart<SwitchPartState>(
    handle as never,
    "thumb",
    mark === undefined ? {} : { children: mark },
  );
  // The hidden form carrier. React treats `checked` as live state and the
  // kernel's `checked` attribute as initial state, so the wrapper drops the
  // translated `defaultChecked` and binds the live value; a hidden field needs
  // a change handler to be controlled, and this one has nothing to do.
  const input = usePart<{ checked: boolean }>(handle as never, "input", {}, (partProps, partState) => {
    const { defaultChecked: _initial, ...rest } = partProps as Record<string, unknown>;
    return createElement("input", {
      ...rest,
      checked: partState.checked === true,
      onChange: noop,
    });
  });
  const control = usePart<SwitchPartState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      // A fragment: the mark and the form carrier sit directly inside the
      // control, exactly as the view-based component renders them.
      children: createElement(Fragment, null, thumb, input),
    },
    render,
  );
  if (!labelled) {
    return control;
  }
  const text = usePart<{ label: string }>(handle as never, "label-text", { children: label });
  return usePart<SwitchPartState>(handle as never, "label", {
    children: createElement(Fragment, null, text, control),
  });
}

export { SwitchRoot, SwitchThumb } from "./switch-parts";
export type { SwitchRootProps } from "./switch-parts";
