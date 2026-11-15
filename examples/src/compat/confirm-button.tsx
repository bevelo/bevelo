// A component built from the primitive layer: usePrimitive + usePart.
//
// This is the escape hatch a reference-style host uses when it wants to own the
// DOM without forking the component. usePrimitive creates and keeps the
// instance; usePart renders the part's element with the kit's attributes,
// merged with the host's own. The result has the same DOM contract as the
// generated <Button>, because it is the same instance view.

import { mergeProps, usePart, usePrimitive } from "@ui-kit/react/primitive";
import { button } from "@ui-kit/core";
import { Button } from "@ui-kit/react";

/** The press contract a host sees, matching <Button onClick>. */
type PressHandler = (event: Event | undefined, details: { source: string }) => unknown;

export interface ConfirmButtonProps {
  readonly label: string;
  readonly onPress?: PressHandler | undefined;
  readonly className?: string | undefined;
  readonly disabled?: boolean | undefined;
}

/**
 * A button whose element the host owns.
 *
 * `mergeProps` is what makes the host's className and the kit's part props
 * compatible: classes join instead of replacing, and a handler the host passes
 * wraps the kit's instead of dropping it.
 */
export function ConfirmButton({ label, onPress, className, disabled }: ConfirmButtonProps) {
  // The conditional spreads are the price of exactOptionalPropertyTypes: an
  // optional prop is passed only when the host actually gave one. A host that
  // forwards its own optional props has to do this, and that is the one idiom
  // here the kit could make cheaper (accept undefined for a schema prop whose
  // value is optional).
  const handle = usePrimitive(button, {
    label,
    ...(disabled === undefined ? {} : { disabled }),
    ...(onPress === undefined ? {} : { onClick: onPress }),
  });
  return usePart("root", handle, mergeProps({ "data-confirm-button": "" }, { className }));
}

export const confirmButtonExample = {
  id: "compat-confirm-button",
  title: "A component from usePrimitive + usePart",
  description:
    "The primitive layer creates one instance and usePart renders its element, so the host owns the DOM and the component still behaves like the generated wrapper.",
  render: () => (
    <div className="row">
      <ConfirmButton label="Save" className="confirm" />
      <Button label="Save" />
    </div>
  ),
} as const;
