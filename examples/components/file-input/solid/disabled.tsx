// The Solid port of components/file-input/react/disabled.tsx (file-input-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { FileInput } from "@bevelo/solid";

/** disabled refuses the picker and drops; the control renders the same. */
export function Example() {
  return (
    <FileInput label="Read-only receipt" disabled dropzone onChange={() => {}} />
  );
}
