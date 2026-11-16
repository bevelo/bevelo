/**
 * @stable
 */
import { createElement, isValidElement } from "react";
import type { ReactElement, ReactNode } from "react";
import { field } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";
import { presentIn, readIn, usePart, usePrimitive } from "./primitive";
import type { PartHostProps, PrimitiveHandle, PrimitiveState } from "./primitive";

const WholeField = createReactComponent(field);

/** Props for `Field`. */
export type FieldProps = PropsOfComponent<typeof WholeField>;

/**
 * The props a composed field takes: the whole component's props, whose children
 * channel is already wide enough for both - a description tree or React nodes.
 *
 * The convenience form takes its caption, hint and error message as props and
 * renders them itself. A composed field takes them as parts instead, because
 * the reference writes them as children - `<Field><FieldLabel>Brand
 * color</FieldLabel><ColorPicker .../></Field>` - and the control between them
 * is a kit component whose content has to stay React's.
 */
export type ComposedFieldProps = FieldProps;

/** The name of the context a field's parts read their handle from. */
const FIELD = "field";

/**
 * The parts this family owns, compared by identity so another family's part
 * cannot switch this component into composition.
 */
const FIELD_PARTS: ReadonlySet<unknown> = new Set<unknown>([
  FieldLabel,
  FieldDescription,
  FieldError,
]);

/** Whether a node tree holds one of this family's parts.
 *
 * The parameter is open because a field's children prop also accepts the kit's
 * description trees: those hold no part, and this answers false for them. */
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

/** The props one field part accepts. */
export type FieldPartProps = PartHostProps<PrimitiveState>;

/**
 * A field, composed out of the parts the host places.
 *
 * Without children this is the generated whole component, unchanged: the label,
 * the control and the messages are all rendered from props. With children it is
 * the composition root: the instance is created and published to the parts, and
 * its own element is never inserted - the host's root element (the kit's
 * `data-slot="field"` box) is the one on screen, with the host's children
 * inside it.
 */
export function Field(props: ComposedFieldProps): ReactElement {
  if (!hasFieldParts(props.children)) {
    return createElement(WholeField, props as FieldProps);
  }
  return createElement(FieldComposition, props);
}

Field.displayName = "Field";

function FieldComposition(props: ComposedFieldProps): ReactElement {
  const { children, render: _render, ...options } = props;
  const handle = usePrimitive(field, { ...options, parts: true } as never);
  const Provider = presentIn(handle, FIELD);
  // Children that reach this branch are parts - React elements, since that is
  // what switched the component - so the description channel a Child[] prop also
  // accepts is not in play here.
  return createElement(Provider, null, usePart("root", handle, { children: children as ReactNode }));
}

/** The handle a part reads, or a message that says how to give it one. */
function useFieldHandle(part: string): PrimitiveHandle {
  const handle = readIn<PrimitiveHandle>(FIELD, { optional: true, part });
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
 * `for`, so clicking the words reaches the control and a screen reader names
 * it. The host's children are the words.
 */
export function FieldLabel(props: FieldPartProps): ReactNode {
  return usePart("label", useFieldHandle("FieldLabel"), props);
}

/**
 * The hint under the control: muted text the control should point at with
 * `aria-describedby`. The field's api reports the ids that exist.
 */
export function FieldDescription(props: FieldPartProps): ReactNode {
  return usePart("description", useFieldHandle("FieldDescription"), props);
}

/**
 * The error message under the control, in the danger colour.
 *
 * It is a part, not a state: whether the message shows is the host's decision
 * (the field's `invalid` flag says what the state is, and the component says so
 * on its root).
 */
export function FieldError(props: FieldPartProps): ReactNode {
  return usePart("error", useFieldHandle("FieldError"), props);
}
