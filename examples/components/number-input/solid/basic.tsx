// The Solid port of components/number-input/react/basic.tsx (number-input-basic): the same
// props and visible behaviour, using @bevelo/solid.
import {
  Field,
  FieldLabel,
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
  NumberInputScrubArea,
} from "@bevelo/solid";

export function Example() {
  return (
    <Field>
      <NumberInput defaultValue={1} min={1}>
        <NumberInputScrubArea pixelsPerStep={4}>
          <FieldLabel>Quantity</FieldLabel>
        </NumberInputScrubArea>
        <NumberInputGroup>
          <NumberInputDecrement />
          <NumberInputControl />
          <NumberInputIncrement />
        </NumberInputGroup>
      </NumberInput>
    </Field>
  );
}
