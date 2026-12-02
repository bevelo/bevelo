// A field on the headless primitive, with the composition surface React has.
//
// `Field` is the whole component when its children are description children (the
// kit's `Child[]`) and the composition root when
// they are host markup: the instance is created in both cases, and a
// `FieldLabel`/`FieldDescription`/`FieldError` under it reads the same instance
// from context.
//
// The ids come from the primitive: `id` wins, otherwise the adapter's
// `createUniqueId` seed keeps a server render and its hydration in agreement.
// The caption's `for`, the required marker's aria-hidden and the disabled click
// guard are the primitive's `labelParts`, so a field and a standalone label
// cannot drift apart.
//
// @stable — follows semver.

import {
  children,
  createContext,
  createMemo,
  mergeProps,
  Show,
  splitProps,
  useContext,
} from "solid-js";
import type { JSX } from "solid-js";
import { fieldPrimitive } from "@bevelo/core";
import type {
  Child,
  PrimitiveFieldApi,
  PrimitiveFieldOptions,
  PrimitiveFieldState,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { isDescriptionContent, renderDescriptionChildren } from "./description-content";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";

type FieldHandle = HeadlessHandle<PrimitiveFieldOptions, PrimitiveFieldState, PrimitiveFieldApi>;

const FieldContext = createContext<FieldHandle | undefined>(undefined);

/** The props one field part accepts: the host's element props plus children. */
export type FieldPartProps = {
  children?: JSX.Element;
  class?: string;
  style?: JSX.CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/**
 * The props a field takes: the whole component's props, plus Solid content.
 *
 * `children` is both channels: a description list is rendered by the field
 * itself, host markup switches the field into composition mode.
 */
export type FieldProps = {
  /** The control's id prefix. Pass it for a stable id in server-rendered output. */
  id?: string;
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  /** The field is known-good; invalid wins when both are set. */
  valid?: boolean;
  /** Composed mode: caption, hint and error exist even while their text is empty. */
  parts?: boolean;
  /** Several fields that belong together, rendered as a native fieldset. */
  items?: readonly Child[];
  children?: JSX.Element | readonly Child[];
  class?: string;
  style?: JSX.CSSProperties;
  /** The reading direction of the field's root. */
  dir?: string;
  ref?: (element: Element) => void;
  /** Receives the field's api (`controlId`, `labelId`, `describedBy`) while mounted. */
  controller?: Controller<PrimitiveFieldApi>;
};

/** The option prop names, in one place for `splitProps`. */
const OPTION_NAMES = [
  "id",
  "label",
  "hint",
  "error",
  "required",
  "disabled",
  "invalid",
  "valid",
  "parts",
  "items",
] as const;

type FieldOptions = Pick<FieldProps, (typeof OPTION_NAMES)[number]>;
type FieldHost = Omit<FieldProps, (typeof OPTION_NAMES)[number]>;

/** The host's own element props: class, style, data-* and aria-*. */
function hostProps(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (props["class"] !== undefined) {
    out["class"] = props["class"];
  }
  if (props["style"] !== undefined) {
    out["style"] = props["style"];
  }
  for (const key of Object.keys(props)) {
    if (key.startsWith("data-") || key.startsWith("aria-")) {
      out[key] = props[key];
    }
  }
  return out;
}

/** The host's ref and channels, in one place for both shapes. */
function rootProps(host: FieldHost): Record<string, unknown> {
  const props = host as Record<string, unknown>;
  return {
    ...hostProps(props),
    ...(props["dir"] === undefined ? {} : { dir: props["dir"] }),
    ...(props["ref"] === undefined ? {} : { ref: props["ref"] }),
  };
}

/** Whether a part's element belongs in the whole component's markup. */
function shown(state: PrimitiveFieldState, text: string): boolean {
  return state.composed || text !== "";
}

/** The caption's content: the words, then the marker hidden from its name. */
function labelContent(state: PrimitiveFieldState): JSX.Element {
  return (
    <>
      {state.label}
      <Show when={state.required}>
        <span aria-hidden="true" data-required-marker="">
          *
        </span>
      </Show>
    </>
  );
}

/** The field's children as Solid markup, from either channel. */
function controlContent(value: unknown): JSX.Element {
  if (value === undefined || value === null) {
    return null;
  }
  return isDescriptionContent(value) ? renderDescriptionChildren(value) : (value as JSX.Element);
}

/**
 * A field. With host markup in `children` it is the composition root; with a
 * description list (or none) it renders the whole component from props.
 */
export function Field(props: FieldProps): JSX.Element {
  const [options, host] = splitProps(props, [...OPTION_NAMES]);
  const handle = usePrimitive(fieldPrimitive, () => options as PrimitiveFieldOptions);
  useControllerAttach(host.controller, handle.api);
  return (
    <FieldContext.Provider value={handle}>
      <FieldBody handle={handle} options={options} host={host} />
    </FieldContext.Provider>
  );
}

/** Decides which shape the field takes; needs to run under the context provider. */
function FieldBody(props: {
  readonly handle: FieldHandle;
  readonly options: FieldOptions;
  readonly host: FieldHost;
}): JSX.Element {
  const resolved = children(() => props.host.children as JSX.Element);
  const composed = createMemo(() => {
    const value = resolved();
    return value !== undefined && value !== null && !isDescriptionContent(value);
  });
  return (
    <Show
      when={composed()}
      fallback={
        <WholeField
          handle={props.handle}
          options={props.options}
          host={props.host}
          control={resolved}
          items={() => props.options.items}
        />
      }
    >
      <FieldRoot handle={props.handle} host={props.host} children={resolved()} />
    </Show>
  );
}

/** The field's root element, with the host's channels and children. */
function FieldRoot(props: {
  readonly handle: FieldHandle;
  readonly host: FieldHost;
  readonly children: JSX.Element;
}): JSX.Element {
  return usePart(props.handle as never, "root", () => ({
    ...rootProps(props.host),
    children: props.children,
  })) as JSX.Element;
}

/** The whole field: every element rendered from props, no host parts. */
function WholeField(props: {
  readonly handle: FieldHandle;
  readonly options: FieldOptions;
  readonly host: FieldHost;
  readonly control: () => unknown;
  readonly items: () => unknown;
}): JSX.Element {
  const state = (): PrimitiveFieldState => props.handle.state() as unknown as PrimitiveFieldState;
  // The parts are built once; `Show` decides whether they are in the tree. A
  // part's children are getters, so their text still follows the state.
  const label = usePart(props.handle as never, "label", () => ({
    children: labelContent(state()),
  }));
  const description = usePart(props.handle as never, "description", () => ({
    children: state().hint,
  }));
  const error = usePart(props.handle as never, "error", () => ({ children: state().error }));
  const legend = usePart(props.handle as never, "legend", () => ({ children: state().label }));
  const group = usePart(props.handle as never, "group", () => ({
    children: controlContent(props.items()),
  }));
  const set = usePart(props.handle as never, "set", () => ({
    children: (
      <>
        {legend}
        {group}
        <Show when={shown(state(), state().hint)}>{description}</Show>
        <Show when={shown(state(), state().error)}>{error}</Show>
      </>
    ),
  }));

  return usePart(props.handle as never, "root", () => ({
    ...rootProps(props.host),
    children: state().set ? (
      set
    ) : (
      <>
        <Show when={shown(state(), state().label)}>{label}</Show>
        {controlContent(props.control())}
        <Show when={shown(state(), state().hint)}>{description}</Show>
        <Show when={shown(state(), state().error)}>{error}</Show>
      </>
    ),
  })) as JSX.Element;
}

/** The handle a part reads, or a message that says how to give it one. */
function useFieldHandle(part: string): FieldHandle {
  const handle = useContext(FieldContext);
  if (handle === undefined) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <Field> (the composition root that creates the instance).",
    );
  }
  return handle;
}

/** The caption. With no children it shows the field's label text and marker. */
export function FieldLabel(props: FieldPartProps): JSX.Element {
  const handle = useFieldHandle("FieldLabel");
  const [local, rest] = splitProps(props, ["children"]);
  return usePart(handle as never, "label", () => ({
    ...hostProps(rest as Record<string, unknown>),
    children:
      local.children !== undefined
        ? local.children
        : labelContent(handle.state() as unknown as PrimitiveFieldState),
  })) as JSX.Element;
}

/** The hint under the control. With no children it shows the field's hint prop. */
export function FieldDescription(props: FieldPartProps): JSX.Element {
  const handle = useFieldHandle("FieldDescription");
  const [local, rest] = splitProps(props, ["children"]);
  return usePart(handle as never, "description", () => ({
    ...hostProps(rest as Record<string, unknown>),
    children:
      local.children !== undefined
        ? local.children
        : (handle.state() as unknown as PrimitiveFieldState).hint,
  })) as JSX.Element;
}

/** The error message under the control. With no children it shows the error prop. */
export function FieldError(props: FieldPartProps): JSX.Element {
  const handle = useFieldHandle("FieldError");
  const [local, rest] = splitProps(props, ["children"]);
  return usePart(handle as never, "error", () => ({
    ...hostProps(rest as Record<string, unknown>),
    children:
      local.children !== undefined
        ? local.children
        : (handle.state() as unknown as PrimitiveFieldState).error,
  })) as JSX.Element;
}

/** The props `FieldControl` takes: an input's own props, which win over the wiring. */
export type FieldControlProps = JSX.InputHTMLAttributes<HTMLInputElement>;

/**
 * The control, wired to the field: its id is the caption's `for`, it is
 * described by the hint and error that exist, and it carries the field's
 * invalid, disabled and required state. Outside a field it is a plain input.
 */
export function FieldControl(props: FieldControlProps): JSX.Element {
  const handle = useContext(FieldContext);
  const state = (): Partial<PrimitiveFieldState> =>
    handle === undefined ? {} : (handle.state() as unknown as PrimitiveFieldState);
  const wiring = {
    get id() {
      return handle?.api.controlId();
    },
    get "aria-describedby"() {
      return handle?.api.describedBy() || undefined;
    },
    get "aria-invalid"() {
      return state().invalid === true ? ("true" as const) : undefined;
    },
    get disabled() {
      return state().disabled === true ? true : undefined;
    },
    get required() {
      return state().required === true ? true : undefined;
    },
    "data-slot": "field-control",
    "data-part": "control",
  };
  return <input {...mergeProps(wiring, props)} />;
}

/** A controller for a `Field`: the ids api, once the field is mounted. */
export function createFieldController(): Controller<PrimitiveFieldApi> {
  return createController<PrimitiveFieldApi>();
}
