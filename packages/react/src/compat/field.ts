/**
 * Compatibility names over Bevelo's field, field set
 * and field group.
 *
 * `useFieldControl` joins a control to the field around it: it returns the
 * field's name and disabled flag and a function that merges the field's label
 * and description references into the control's props.
 */
import type { FieldError } from "../field";
import { fieldPrimitive } from "@bevelo/core";
import type {
  PrimitiveFieldApi,
  PrimitiveFieldOptions,
  PrimitiveFieldState,
  PrimitiveFactory,
  PrimitiveOptions,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import { useContext } from "react";
import { FieldContext, FieldNameContext, type FieldHandleOf } from "../field-context";

type FieldLinks = ReturnType<FieldHandleOf["api"]["linksFor"]>;

export type FieldOptions = PrimitiveFieldOptions;
export type FieldState = PrimitiveFieldState;
export type FieldApi = PrimitiveFieldApi;
export type FieldPrimitive = typeof fieldPrimitive;
export type FieldDescriptionState = PrimitiveFieldState;
export type FieldErrorState = PrimitiveFieldState;
export type FieldErrorProps = ComponentProps<typeof FieldError>;
export type ValidityKey = "valid" | "invalid";
export type FieldSetOptions = PrimitiveOptions & {
  readonly disabled?: boolean | undefined;
};
export interface FieldSetState {
  readonly disabled: boolean;
}
export type FieldSetPrimitive = PrimitiveFactory<
  FieldSetOptions,
  FieldSetState,
  Record<string, never>
>;
export type FieldGroupOptions = PrimitiveOptions;
export type FieldGroupState = Record<string, never>;
export type FieldGroupPrimitive = PrimitiveFactory<
  FieldGroupOptions,
  FieldGroupState,
  Record<string, never>
>;

/** The field around the calling control, or null when there is none. */
export function useFieldControl(): {
  readonly name: string | undefined;
  readonly disabled: boolean | undefined;
  readonly props: <Props extends Record<string, unknown>>(props: Props) => Props & FieldLinks;
} | null {
  const field = useContext(FieldContext);
  const name = useContext(FieldNameContext);
  if (field === null) {
    return null;
  }
  return {
    name,
    disabled: field.instance.get().disabled,
    props: <Props extends Record<string, unknown>>(props: Props): Props & FieldLinks => ({
      ...props,
      ...field.api.linksFor("input", props),
    }),
  };
}
