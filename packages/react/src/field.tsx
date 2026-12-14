/**
 * @stable
 */
import {
  cloneElement,
  createContext,
  createElement,
  isValidElement,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties, HTMLAttributes, ReactElement, ReactNode, Ref } from "react";
import { fieldPrimitive, isDescriptionChild } from "@bevelo/core";
import type {
  Child,
  FieldApi,
  PrimitiveFieldOptions,
  PrimitiveFieldState,
} from "@bevelo/core";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes } from "./describe";
import { FieldContext, FieldNameContext, type FieldHandleOf } from "./field-context";
import {
  FieldValidityContext,
  errorShown,
  useControlValidity,
  type ControlValidity,
  type FieldValidity,
  type ValidityKey,
} from "./field-validity";
import { hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import { mergeRefs, renderElement } from "./primitive";
import type { RenderProp } from "./primitive";

/**
 * What a field's `ref` receives is the root element. The api the docs use to
 * wire a control to the ids the field actually rendered is attached to a
 * `controller` while the field is mounted.
 */

/** The props one field part accepts: the host's element props plus children. */
export type FieldPartProps = Omit<HTMLAttributes<HTMLElement>, "children"> & {
  children?: ReactNode;
  render?: RenderProp<Record<string, unknown>, Record<string, unknown>> | ReactElement | undefined;
};

/**
 * The props a field takes: the whole component's props, plus React content and
 * the host's channels.
 *
 * `children` is both channels: a description list (the kit's own Child[]) is
 * rendered by the field's renderer, while React nodes are placed as they are.
 * The composed form is detected from the parts in that tree.
 */
export type FieldProps = {
  /** The control's id prefix. Pass it for a stable id in server-rendered output. */
  id?: string;
  name?: string;
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean | undefined;
  /** The field is known-good; invalid wins when both are set. */
  valid?: boolean | undefined;
  dir?: string;
  /** Composed mode: caption, hint and error render even while their text is empty. */
  parts?: boolean;
  /** Several fields that belong together, rendered as a native fieldset. */
  items?: readonly Child[];
  children?: ReactNode | readonly Child[];
  className?: string;
  style?: CSSProperties;
  render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  ref?: Ref<HTMLElement>;
  /** Receives the field's api (`controlId`, `labelId`, `describedBy`) while mounted. */
  controller?: Controller<FieldApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/**
 * The props a composed field takes.
 *
 * Its own name because it is the public one: a composed field takes the whole
 * component's props either way, and `children` accepts both a description list
 * and React nodes.
 */
export type ComposedFieldProps = FieldProps;

const FieldSetScopeContext = /* @__PURE__ */ createContext<boolean>(false);

/** What a field set passes to the fields and the description inside it. */
const FieldSetContext = /* @__PURE__ */ createContext<{
  readonly disabled: boolean;
  readonly descriptionId: string;
  readonly setDescribed: (described: boolean) => void;
} | null>(null);

/** The id a field set's legend takes, which the set is named by. */
const LegendIdContext = /* @__PURE__ */ createContext<string | undefined>(undefined);

/**
 * The parts this family owns, compared by identity so another family's part
 * cannot switch this component into composition.
 */
const FIELD_PARTS: ReadonlySet<unknown> = /* @__PURE__ */ new Set<unknown>([
  FieldLabel,
  FieldControl,
  FieldDescription,
  FieldError,
]);

/** Whether a node tree holds one of this family's parts. */
function hasFieldParts(node: unknown): boolean {
  if (Array.isArray(node)) {
    return node.some((child) => hasFieldParts(child));
  }
  if (!isValidElement(node)) {
    return false;
  }
  if (FIELD_PARTS.has(node.type)) {
    return true;
  }
  // A part counts wherever the host put it: a row or a wrapper around the
  // caption is still the host composing this field.
  return hasFieldParts((node.props as { children?: ReactNode }).children);
}

/**
 * A field, composed out of the parts the host places.
 *
 * Without a part in `children` this is the whole component, rendered by React
 * itself: the caption, the control and the messages are all props. With a part
 * it is the composition root: the instance is created and published to the
 * parts, and the root element is React's, with the host's children inside it.
 */
export function Field(props: FieldProps): ReactElement {
  const set = useContext(FieldSetContext);
  // A disabled field set disables the fields inside it, as a native fieldset does.
  const inherited = set?.disabled === true && props.disabled === undefined ? { ...props, disabled: true } : props;
  if (!hasFieldParts(inherited.children)) {
    return createElement(WholeField, inherited);
  }
  return createElement(FieldComposition, inherited);
}

Field.displayName = "Field";

/** A controller for a `Field`: the ids api, once the field is mounted. */
export function createFieldController(): Controller<FieldApi> {
  return createController<FieldApi>();
}

const OPTION_NAMES: ReadonlySet<string> = /* @__PURE__ */ new Set([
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
]);

/** The primitive's options, split from the element props. */
function optionsOf(props: FieldProps): PrimitiveFieldOptions {
  const options: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (OPTION_NAMES.has(key)) {
      options[key] = value;
    }
  }
  return options as PrimitiveFieldOptions;
}

/**
 * The field's validity, from what the host passed and what the control reports.
 * A host's `invalid` decides on its own; otherwise a problem shows once revealed.
 */
function fieldValidityOf(
  props: FieldProps,
  validity: ControlValidity,
  disabled: boolean,
): FieldValidity {
  const external = props.invalid;
  return {
    external,
    shown: external ?? validity.revealed,
    bad: external ?? !validity.valid,
    disabled,
    explicit: props.error ?? "",
    flags: validity.flags,
  };
}

/** The primitive's `invalid` and `error` options for the validity the field has now. */
function validityOptionsOf(
  props: FieldProps,
  validity: ControlValidity,
): { readonly invalid: boolean; readonly error: string; readonly required: boolean } {
  const invalid = (props.invalid ?? validity.revealed) && (props.invalid ?? !validity.valid);
  return {
    invalid,
    error: props.error || (invalid ? validity.message : ""),
    // A control that is required on its own (an Input with `required`) marks the field too.
    required: props.required ?? validity.required,
  };
}

/** The state a headless field carries, in the primitive's own terms. */
function stateOf(handle: FieldHandleOf): PrimitiveFieldState {
  return handle.state as unknown as PrimitiveFieldState;
}

/** Whether a part's element belongs in the whole component's markup. */
function shown(state: PrimitiveFieldState, text: string): boolean {
  return state.composed || text !== "";
}

/** The caption's content: the words, then the marker hidden from its name. */
function labelContent(state: Record<string, unknown>): ReactNode {
  const text = typeof state["label"] === "string" ? state["label"] : "";
  return (
    <>
      {text}
      {state["required"] === true
        ? createElement(
            "span",
            { key: "required", "aria-hidden": "true", "data-required-marker": "" },
            "*",
          )
        : null}
    </>
  );
}

/** Whether a value is a description child rather than React content. */
const MEMO_TYPE = Symbol.for("react.memo");
const FORWARD_REF_TYPE = Symbol.for("react.forward_ref");

/** The name a component is known by, the way the description converter names it. */
function componentNameOf(type: unknown): string {
  let current: unknown = type;
  for (let depth = 0; depth < 4; depth += 1) {
    if (current === undefined || current === null) {
      break;
    }
    const candidate = current as {
      displayName?: unknown;
      name?: unknown;
      type?: unknown;
      render?: unknown;
    };
    if (typeof candidate.displayName === "string" && candidate.displayName !== "") {
      return candidate.displayName;
    }
    if (typeof candidate.name === "string" && candidate.name !== "") {
      return candidate.name;
    }
    const inner = candidate.type ?? candidate.render;
    if (inner === undefined || inner === current) {
      break;
    }
    current = inner;
  }
  return "Unknown";
}

/** Whether a type is a React component: a function, or a memo or forwardRef wrapper. */
function isComponentType(type: unknown): boolean {
  if (typeof type === "function") {
    return true;
  }
  if (typeof type !== "object" || type === null) {
    return false;
  }
  const kind = (type as { $$typeof?: unknown }).$$typeof;
  return kind === MEMO_TYPE || kind === FORWARD_REF_TYPE;
}

/**
 * Refuses a React component in a whole field's children.
 *
 * The walk goes through arrays and each element's own children. Host elements,
 * fragments and their styled DOM children pass; only a component type is refused,
 * because a field's children are content, not a slot a component can fill.
 */
function refuseComponents(node: unknown): void {
  if (Array.isArray(node)) {
    for (const child of node) {
      refuseComponents(child);
    }
    return;
  }
  if (!isValidElement(node)) {
    return;
  }
  const type = node.type as unknown;
  if (isComponentType(type)) {
    const name = componentNameOf(type);
    throw new Error(
      `Field: "${name}" is a React component and cannot be a child of a field. A field's children are its content: render "${name}" beside the field, or pass a DOM element or description children ({ tag, attrs, on, children } | string | number).`,
    );
  }
  refuseComponents((node.props as { children?: ReactNode }).children);
}

/**
 * Renders the description children a field accepts, and passes React content
 * through.
 *
 * Both channels are one prop: a host that builds Child[] from data and a host
 * writing JSX both get their nodes on screen. The description tree is turned
 * into React elements here.
 */
function renderChildren(children: ReactNode | readonly Child[] | undefined): ReactNode {
  if (children === undefined) {
    return undefined;
  }
  const list: readonly unknown[] = Array.isArray(children) ? children : [children];
  if (!list.every(isDescriptionChild)) {
    return children as ReactNode;
  }
  return descriptionNodes(list as readonly Child[]);
}

/** The whole field: every element rendered from props, no host parts. */
function WholeField(props: FieldProps): ReactElement {
  const { children, items, render, ref, controller } = props;
  refuseComponents(children);
  const controlId = useRef<string | undefined>(undefined);
  const element = useRef<HTMLElement | null>(null);
  const validity = useControlValidity(controlId, element);
  const handle = usePrimitive(fieldPrimitive, {
    ...optionsOf(props),
    ...validityOptionsOf(props, validity),
  });
  controlId.current = handle.api.controlId();
  const fieldRef = useMemo(() => mergeRefs<HTMLElement>(element, ref), [ref]);
  useControllerAttach(controller, handle.api);
  const state = stateOf(handle);
  const channels = hostChannelProps(props as unknown as Record<string, unknown>);

  const label = usePart(handle, "label", { children: labelContent(state) });
  const description = usePart(handle, "description", {
    children: state.hint === "" ? undefined : state.hint,
  });
  const error = usePart(handle, "error", {
    children: state.error === "" ? undefined : state.error,
  });
  const legend = usePart(handle, "legend", { children: state.label });
  const group = usePart(handle, "group", { children: renderChildren(items) });
  const set = usePart(handle, "set", {
    children: (
      <>
        {legend}
        {group}
        {shown(state, state.hint) ? description : null}
        {shown(state, state.error) ? error : null}
      </>
    ),
  });

  const content: ReactNode = state.set ? (
    set
  ) : (
    <>
      {shown(state, state.label) ? label : null}
      {renderChildren(children)}
      {shown(state, state.hint) ? description : null}
      {shown(state, state.error) ? error : null}
    </>
  );

  return usePart(
    handle,
    "root",
    { ...channels, ref: fieldRef, children: content },
    render,
  ) as ReactElement;
}

/** The composition root: it creates the instance and publishes it to its parts. */
function FieldComposition(props: FieldProps): ReactElement {
  const { children, dir, ref, controller } = props;
  const controlId = useRef<string | undefined>(undefined);
  const element = useRef<HTMLElement | null>(null);
  const validity = useControlValidity(controlId, element);
  const handle = usePrimitive(fieldPrimitive, {
    ...optionsOf(props),
    ...validityOptionsOf(props, validity),
    parts: true,
  });
  controlId.current = handle.api.controlId();
  const fieldRef = useMemo(() => mergeRefs<HTMLElement>(element, ref), [ref]);
  useControllerAttach(controller, handle.api);
  const channels = hostChannelProps(props as unknown as Record<string, unknown>);
  const published = fieldValidityOf(props, validity, stateOf(handle).disabled);
  return createElement(
    FieldNameContext.Provider,
    { value: props.name },
    createElement(
      FieldContext.Provider,
      { value: handle },
      createElement(
        FieldValidityContext.Provider,
        { value: published },
        usePart(handle, "root", { ...channels, ...(dir === undefined ? {} : { dir }), ref: fieldRef, children }) as ReactNode,
      ),
    ),
  ) as ReactElement;
}

/** The handle a part reads, or a message that says how to give it one. */
function useFieldHandle(part: string): FieldHandleOf {
  const handle = useContext(FieldContext);
  if (handle === null) {
    throw new Error(
      "<" +
        part +
        "> must be rendered inside <Field> (the composition root that creates the instance).",
    );
  }
  return handle;
}

/**
 * The caption, wired to the control: it carries the field's label id and its
 * `for`, so clicking the words reaches the control and a screen reader names it.
 * The host's children are the words; with none, the field's label prop is.
 */
export function FieldLabel(props: FieldPartProps): ReactNode {
  const ctx = useContext(FieldContext);
  // Outside a field the label wraps the whole field, and names the control inside it the way a native label does.
  if (ctx === null) {
    const { children, render: _r, ...rest } = props;
    return createElement("label", { "data-slot": "field-label", "data-part": "label", ...rest }, children);
  }
  const handle = useFieldHandle("FieldLabel");
  const { children, ...rest } = props;
  return usePart(handle, "label", {
    ...rest,
    children:
      children !== undefined
        ? children
        : labelContent(handle.state as unknown as Record<string, unknown>),
  });
}

/**
 * The hint under the control: muted text the control should point at with
 * `aria-describedby`. The field's api reports the ids that exist.
 */
export function FieldDescription(props: FieldPartProps): ReactNode {
  const inSet = useContext(FieldSetScopeContext);
  const ctx = useContext(FieldContext);
  const set = useContext(FieldSetContext);
  // A description of the set itself makes the set described by it.
  useLayoutEffect(() => {
    if (ctx !== null || set === null) {
      return;
    }
    set.setDescribed(true);
    return () => set.setDescribed(false);
  }, [ctx, set]);
  if (ctx === null && inSet) {
    const { children, render: _r, ...rest } = props;
    return createElement(
      "p",
      { id: set?.descriptionId, "data-slot": "field-description", "data-part": "description", ...rest },
      children,
    );
  }
  const handle = useFieldHandle("FieldDescription");
  const { children, render, ...rest } = props;
  const content =
    children !== undefined ? children : (handle.state as { hint?: string }).hint ?? "";
  return usePart(
    handle,
    "description",
    {
      ...rest,
      children: content,
    },
    render,
  );
}

export function FieldControl(
  props: Omit<HTMLAttributes<HTMLInputElement>, "children"> & {
    readonly type?: string | undefined;
    readonly name?: string | undefined;
    readonly value?: string | undefined;
    readonly defaultValue?: string | undefined;
    readonly placeholder?: string | undefined;
    readonly disabled?: boolean | undefined;
    readonly readOnly?: boolean | undefined;
    readonly required?: boolean | undefined;
    readonly autoComplete?: string | undefined;
    readonly render?: RenderProp<Record<string, unknown>, Record<string, unknown>> | ReactElement | undefined;
    readonly ref?: Ref<HTMLInputElement> | undefined;
    readonly onChange?: React.ChangeEventHandler<HTMLInputElement> | undefined;
  },
): ReactNode {
  const handle = useContext(FieldContext);
  const { render, ...rest } = props;
  const state = (handle?.state ?? {}) as {
    readonly disabled?: boolean;
    readonly invalid?: boolean;
    readonly required?: boolean;
  };
  const controlProps: Record<string, unknown> = {
    id: rest.id ?? (handle ? handle.api.controlId() : undefined),
    "aria-describedby": rest["aria-describedby"] ?? (handle ? handle.api.describedBy() || undefined : undefined),
    "aria-invalid": rest["aria-invalid"] ?? (state.invalid ? "true" : undefined),
    "data-slot": "field-control",
    "data-part": "control",
    disabled: rest.disabled ?? state.disabled,
    required: rest.required ?? state.required,
    ...rest,
  };
  if (typeof render === "function") {
    return render(controlProps, state as Record<string, unknown>);
  }
  if (isValidElement(render)) {
    return cloneElement(render as ReactElement<Record<string, unknown>>, controlProps);
  }
  return createElement("input", controlProps);
}

export function FieldSet(
  props: HTMLAttributes<HTMLFieldSetElement> & { readonly disabled?: boolean | undefined },
): ReactNode {
  const { children, ...rest } = props;
  // The legend names the set, also when it renders as something other than a <legend>.
  const legendId = useId();
  const descriptionId = useId();
  const [described, setDescribed] = useState(false);
  const disabled = rest.disabled === true;
  const scope = useMemo(() => ({ disabled, descriptionId, setDescribed }), [disabled, descriptionId]);
  return createElement(
    FieldSetScopeContext.Provider,
    { value: true },
    createElement(
      FieldSetContext.Provider,
      { value: scope },
      createElement(
        LegendIdContext.Provider,
        { value: legendId },
        createElement(
          "fieldset",
          {
            "data-slot": "field-set",
            "data-part": "set",
            "data-disabled": disabled ? "" : undefined,
            "aria-labelledby": legendId,
            "aria-describedby": described ? descriptionId : undefined,
            ...rest,
          },
          children,
        ),
      ),
    ),
  );
}

export function FieldLegend(
  props: HTMLAttributes<HTMLLegendElement> & {
    readonly render?: RenderProp<Record<string, unknown>, Record<string, unknown>> | ReactElement | undefined;
  },
): ReactNode {
  const legendId = useContext(LegendIdContext);
  const { children, render, id, ...rest } = props;
  return renderElement(
    "legend",
    { "data-slot": "field-legend", "data-part": "legend", id: id ?? legendId, ...rest, children },
    render,
  );
}

export function FieldGroup(props: HTMLAttributes<HTMLDivElement>): ReactNode {
  const { children, ...rest } = props;
  return createElement("div", { "data-slot": "field-group", "data-part": "group", ...rest }, children);
}

/**
 * The error message under the control, in the danger colour.
 *
 * It is a part, not a state: whether the message shows is the host's decision
 * (the field's `invalid` flag says what the state is, and the component says so
 * on its root).
 */
export function FieldError(
  props: FieldPartProps & { readonly match?: boolean | ValidityKey | undefined },
): ReactNode {
  const inSet = useContext(FieldSetScopeContext);
  const ctx = useContext(FieldContext);
  if (ctx === null && inSet) {
    const { children, match: _m, render: _r, ...rest } = props;
    return createElement("div", { "data-slot": "field-error", "data-part": "error", ...rest }, children);
  }
  const handle = useFieldHandle("FieldError");
  const validity = useContext(FieldValidityContext);
  const { children, match, render: _r, ...rest } = props;
  if (!errorShown(match, validity)) {
    return null;
  }
  const err = (handle.state as { error?: string }).error ?? "";
  return createElement(FieldErrorPart, {
    handle,
    props: { ...rest, children: children !== undefined ? children : err },
  });
}

/** The error part itself, rendered only while `FieldError` decides it shows. */
function FieldErrorPart({
  handle,
  props,
}: {
  readonly handle: FieldHandleOf;
  readonly props: Record<string, unknown>;
}): ReactNode {
  return usePart(handle, "error", props);
}

// The compatibility names for this entry.
export * from "./compat/field";
