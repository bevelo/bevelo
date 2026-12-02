// The Solid port of components/select/react/disabled.tsx (select-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Select } from "@bevelo/solid";

const sizes = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

/** disabled removes the tab stop and refuses every key and click. */
export function Example() {
  return <Select label="Size" options={sizes} defaultValue="large" disabled />;
}
