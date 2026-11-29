// The Solid adapter for the switch primitive.
//
// The primitive owns the state, the attributes and the listeners; Solid owns
// every element. This is the headless path — the same parts React's wrapper
// places, with Solid's own idioms: props are read through `splitProps` so the
// update effect tracks exactly the options, and the parts are ordinary JSX.
//
// `checked` on the hidden form carrier is the one place the adapters differ.
// React reads a `checked` attribute as initial state and warns when both
// `checked` and `defaultChecked` are present, so React binds the live value and
// drops the translated prop. Solid assigns `checked` as a DOM property, so it
// passes the live value explicitly here; the primitive's attributes are dropped
// for `false`, and a form carrier must go back to unchecked when the switch
// does.
//
// @stable — follows semver.

import { Show, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { isServer } from "solid-js/web";
import { createElement as createDescription, switchPrimitive } from "@ui-kit/core";
import type { Child, Description } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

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
   * Custom content for the moving mark; it replaces the drawn thumb. Solid nodes
   * render as they are; a `Child[]` (the description list a `@ui-kit/icons` icon
   * returns) is converted the way the view-based component rendered it.
   */
  indicator?: JSX.Element | readonly Child[];
  id?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the control's element. It receives the part's props and state. */
  render?: HeadlessPartRender<SwitchPartState>;
  /** The control element. */
  ref?: unknown;
  /** Content for the mark, when `indicator` is not given. */
  children?: JSX.Element;
} & {
  [key: `data-${string}`]: string | number | boolean | undefined;
  [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "checked",
  "defaultChecked",
  "disabled",
  "readOnly",
  "invalid",
  "label",
  "ariaLabel",
  "labelledBy",
  "name",
  "value",
  "form",
  "indicator",
  "onChange",
  "onCheckedChange",
  "render",
  "children",
] as const;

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

/**
 * The descriptions as DOM nodes, built by core's renderer — the same renderer the
 * view-based component used for this prop, so the mark looks exactly as it did.
 * Descriptions need a DOM, so a server render has no mark: the thumb element and
 * its hooks still render, only the host's content is client-side. That is the
 * one place this wrapper cannot match `indicator`'s previous server output.
 */
function descriptionNodes(children: readonly Child[]): Node[] {
  const nodes: Node[] = [];
  for (const child of children) {
    if (typeof child === "string" || typeof child === "number") {
      nodes.push(document.createTextNode(String(child)));
      continue;
    }
    if (child !== null && typeof child === "object" && "tag" in child) {
      nodes.push(createDescription(child as Description));
    }
  }
  return nodes;
}

/** The mark's content: Solid nodes as they are, descriptions converted. */
function markContent(indicator: JSX.Element | readonly Child[]): JSX.Element {
  if (!isDescriptionList(indicator)) {
    return indicator as JSX.Element;
  }
  if (isServer) {
    return undefined as unknown as JSX.Element;
  }
  return descriptionNodes(indicator) as unknown as JSX.Element;
}

export function Switch(props: SwitchProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  // A function, not an object: the adapter reads it inside its update effect,
  // so every prop read here is tracked and a changed option reaches the
  // primitive.
  const options = () => ({
    ...(local.checked === undefined ? {} : { checked: local.checked }),
    ...(local.defaultChecked === undefined ? {} : { defaultChecked: local.defaultChecked }),
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    invalid: local.invalid === true,
    label: local.label ?? "",
    ariaLabel: local.ariaLabel ?? "",
    labelledBy: local.labelledBy ?? "",
    name: local.name ?? "",
    value: local.value ?? "",
    ...(local.form === undefined ? {} : { form: local.form }),
    // A flag, not the content: the kernel has no children.
    indicator: local.indicator !== undefined,
    // Both names go in; the kernel folds the alias and calls it once.
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onCheckedChange === undefined ? {} : { onCheckedChange: local.onCheckedChange }),
  });

  const handle = usePrimitive(switchPrimitive, options);
  const state = (): SwitchPartState => handle.state() as unknown as SwitchPartState;

  const mark = (): JSX.Element | undefined =>
    local.indicator === undefined ? local.children : markContent(local.indicator);

  const thumb = usePart<SwitchPartState>(handle, "thumb", () => {
    const content = mark();
    return content === undefined ? {} : { children: content };
  });

  const input = usePart<{ checked: boolean }>(
    handle,
    "input",
    {},
    (partProps, partState) => <input {...partProps} checked={partState.checked === true} />,
  );

  const control = usePart<SwitchPartState>(
    handle,
    "root",
    () => ({ ...element, children: [thumb, input] }),
    local.render,
  );

  // Every part is read unconditionally: `label`/`label-text` are `when`-gated in
  // the primitive, so they render nothing in the bare-control shape, and the
  // shape itself is fixed when the instance is created.
  const text = usePart<{ label: string }>(handle, "label-text", () => ({
    children: local.label ?? "",
  }));
  const row = usePart<SwitchPartState>(handle, "label", () => ({
    children: [text, control],
  }));

  return <Show when={state().labelled === true} fallback={control}>{row}</Show>;
}
