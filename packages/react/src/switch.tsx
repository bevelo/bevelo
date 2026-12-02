/**
 * @stable
 */
import {
  Children,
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
import { isDescriptionList, switchPrimitive } from "@bevelo/core";
import type { Child, Description } from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNode } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { createPartPresenceContext, useAnnouncePart, usePartPresence } from "./part-presence";
import type { PartElementProps, RenderProp } from "./primitive";
import { SwitchThumb as SwitchPartsThumb } from "./switch-parts";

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

/** Imperative handle for `Switch`. */
export interface SwitchApi {
  toggle(): void;
  checked(): boolean;
  setChecked(checked: boolean, options?: { readonly reason?: string | undefined }): void;
}

/** Creates an imperative controller for a `Switch`. */
export function createSwitchController(): Controller<SwitchApi> {
  return createController<SwitchApi>();
}

export type SwitchProps = {
  checked?: boolean;
  defaultChecked?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  /** Makes the form carrier required, so an unchecked switch blocks submission. */
  required?: boolean;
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
   * render as they are; a `Child[]` (the description list a `@bevelo/icons` icon
   * returns) is converted the way the view-based component rendered it.
   */
  indicator?: ReactNode | readonly Child[];
  controller?: Controller<SwitchApi> | Controller<Record<string, unknown>> | undefined;
  id?: string;
  className?: string;
  style?: CSSProperties;
  /** Replace the control's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<SwitchPartState>, SwitchPartState>;
  /** The control element. */
  ref?: Ref<HTMLButtonElement>;
  /** Content for the mark, or compound SwitchThumb children. */
  children?: ReactNode;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type SwitchHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;
const SwitchCompoundContext = createContext<SwitchHandle | null>(null);
const SwitchPartPresence = createPartPresenceContext();

const noop = (): void => {};

function hasCompoundThumb(node: ReactNode): boolean {
  let found = false;
  Children.forEach(node, (child) => {
    if (found || !isValidElement(child)) {
      return;
    }
    if (child.type === SwitchThumb || child.type === SwitchPartsThumb) {
      found = true;
      return;
    }
    const nested = (child.props as { readonly children?: ReactNode } | null)?.children;
    if (nested !== undefined && hasCompoundThumb(nested)) {
      found = true;
    }
  });
  return found;
}

type SwitchThumbProps = ComponentPropsWithoutRef<"span"> & {
  readonly render?: RenderProp<PartElementProps<SwitchPartState>, SwitchPartState>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/** The switch thumb part, working inside both `Switch` and `SwitchRoot`. */
export function SwitchThumb(props: SwitchThumbProps): ReactNode {
  useAnnouncePart(SwitchPartPresence);
  const handle = useContext(SwitchCompoundContext);
  if (handle === null) {
    return createElement(SwitchPartsThumb, props as never);
  }
  const { render, children, ...rest } = props;
  return usePart<SwitchPartState>(
    handle as never,
    "thumb",
    children === undefined ? rest : { ...rest, children },
    render as never,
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
    required = false,
    label = "",
    ariaLabel = "",
    labelledBy = "",
    name = "",
    value = "",
    form,
    onChange,
    onCheckedChange,
    indicator,
    controller,
    className,
    style,
    render,
    children,
    ...element
  } = props;

  const resolvedAriaLabel =
    ariaLabel || (typeof element["aria-label"] === "string" ? element["aria-label"] : "");

  const handle = usePrimitive(switchPrimitive, {
    ...(checked === undefined ? {} : { checked }),
    ...(defaultChecked === undefined ? {} : { defaultChecked }),
    disabled,
    readOnly,
    invalid,
    label,
    ariaLabel: resolvedAriaLabel,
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
  useControllerAttach(controller as Controller<Record<string, unknown>> | undefined, {
    ...(handle.api as Record<string, unknown>),
    setChecked: (next: boolean) => {
      const api = handle.api as { set?: (v: boolean) => void; toggle?: () => void; checked?: () => boolean };
      if (api.set) api.set(next);
      else if (api.checked && api.checked() !== next) api.toggle?.();
    },
  });

  const state = handle.state as unknown as SwitchPartState;
  const labelled = state.labelled === true;
  // The walk settles server markup and the first render; a thumb wrapped in a
  // host component announces itself once mounted.
  const [thumbMounted, announceThumb] = usePartPresence();
  const useCompound = thumbMounted || hasCompoundThumb(children);

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // called conditionally, and a part the shape excludes simply renders null.
  const mark = useCompound
    ? undefined
    : indicator === undefined
      ? children
      : markContent(indicator);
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
      ...(required ? { required: true } : {}),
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
      children: createElement(Fragment, null, useCompound ? children : thumb, input),
    },
    render,
  );
  const text = usePart<{ label: string }>(handle as never, "label-text", { children: label });
  const row = usePart<SwitchPartState>(handle as never, "label", {
    children: createElement(Fragment, null, text, control),
  });
  return createElement(
    SwitchPartPresence.Provider,
    { value: announceThumb },
    createElement(
      SwitchCompoundContext.Provider,
      { value: handle as unknown as SwitchHandle },
      labelled ? row : control,
    ),
  );
}

