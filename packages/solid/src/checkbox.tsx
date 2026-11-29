// The Solid adapter for the checkbox primitive.
//
// The primitive owns the state, the two shapes, the attributes and the keyboard
// grammar; Solid owns every element. This is the headless path — the same parts
// React's wrapper places.
//
// `indeterminate` is the one place the adapters differ. It is a DOM property with
// no attribute, so the primitive carries it in the input part's *state*; React
// writes it through a ref, while Solid assigns it as a property. The spread below
// keeps both `checked` and `indeterminate` live without a second effect.
//
// @stable — follows semver.

import { Show, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { isServer } from "solid-js/web";
import { checkboxPrimitive, createElement as createDescription } from "@ui-kit/core";
import type { Child, Description } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";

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
  checked?: boolean;
  defaultChecked?: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  invalid?: boolean;
  required?: boolean;
  name?: string;
  value?: string;
  /** Associates the native input with a form it is not inside. */
  form?: string;
  label?: string;
  /** Render `button[role=checkbox]` instead of the native input. */
  renderAsButton?: boolean;
  onChange?: (checked: boolean) => void;
  onCheckedChange?: (checked: boolean) => void;
  /**
   * Custom content for the drawn mark. Solid nodes render as they are; a
   * `Child[]` (the description list a `@ui-kit/icons` icon returns) is converted
   * the way the view-based component rendered it.
   */
  indicator?: JSX.Element | readonly Child[];
  id?: string;
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the control's element. It receives the part's props and state. */
  render?: HeadlessPartRender<CheckboxPartState>;
  /** The control element (the box, or the button in the button shape). */
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OPTION_KEYS = [
  "checked",
  "defaultChecked",
  "indeterminate",
  "disabled",
  "readOnly",
  "invalid",
  "required",
  "name",
  "value",
  "form",
  "label",
  "renderAsButton",
  "indicator",
  "onChange",
  "onCheckedChange",
  "render",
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
 * view-based component used for this prop. A server render has no DOM, so the
 * mark's host content is client-side there; the mark element and its hooks still
 * render.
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

export function Checkbox(props: CheckboxProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const options = () => ({
    ...(local.checked === undefined ? {} : { checked: local.checked }),
    ...(local.defaultChecked === undefined ? {} : { defaultChecked: local.defaultChecked }),
    indeterminate: local.indeterminate === true,
    disabled: local.disabled === true,
    readOnly: local.readOnly === true,
    invalid: local.invalid === true,
    required: local.required === true,
    name: local.name ?? "",
    value: local.value ?? "",
    ...(local.form === undefined ? {} : { form: local.form }),
    label: local.label ?? "",
    renderAsButton: local.renderAsButton === true,
    indicator: local.indicator !== undefined,
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onCheckedChange === undefined ? {} : { onCheckedChange: local.onCheckedChange }),
  });

  const handle = usePrimitive(checkboxPrimitive, options);
  // The shape is a creation-time choice in the primitive, so reading it once is
  // correct: the part name cannot change for this instance.
  const created = handle.instance.get();
  const asButton = created.asButton === true;
  const labelled = created.labelled === true;
  const state = () => handle.instance.get();

  const mark = (): JSX.Element | undefined =>
    local.indicator === undefined ? undefined : markContent(local.indicator);

  const markElement = usePart(handle, "indicator", () => {
    const content = mark();
    return content === undefined ? {} : { children: content };
  });

  // `checked` is a live property here, and `indeterminate` has no attribute at
  // all: Solid assigns both from the part's state, so a controlled checkbox and
  // a mixed one stay in step without an effect.
  //
  // The extra `onChange` is the one thing Solid does not do for a controlled
  // field: it only writes a property when the bound signal changes, so a box
  // whose state did not move (controlled, read-only, disabled) keeps the value
  // the browser just produced. Restoring it from the state is what the view
  // component's DOM sync did. It chains after the primitive's own change
  // listener, so the state it reads is already the post-gesture one.
  const inputElement = usePart<{ checked: boolean; indeterminate: boolean }>(
    handle,
    "input",
    {
      onChange: (event: Event) => {
        const node = event.currentTarget;
        if (!(node instanceof HTMLInputElement)) {
          return;
        }
        const live = state();
        node.checked = live.checked === true;
        node.indeterminate = live.indeterminate === true;
      },
    },
    (partProps, partState) =>
      (
        <input
          {...(partProps as JSX.InputHTMLAttributes<HTMLInputElement>)}
          {...({
            get checked() {
              return partState.checked === true;
            },
            get indeterminate() {
              return partState.indeterminate === true;
            },
          } as unknown as JSX.InputHTMLAttributes<HTMLInputElement>)}
        />
      ),
  );

  const control = usePart<CheckboxPartState>(
    handle,
    asButton ? "control" : "root",
    () => ({
      ...element,
      children: asButton ? markElement : [inputElement, markElement],
    }),
    local.render,
  );

  const text = usePart<{ label: string }>(handle, "label-text", () => ({
    children: local.label ?? "",
  }));
  const row = usePart<CheckboxPartState>(handle, "label", () => ({
    children: [control, text],
  }));

  return <Show when={labelled} fallback={control}>{row}</Show>;
}
