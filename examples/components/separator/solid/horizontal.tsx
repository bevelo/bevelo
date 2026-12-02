// The Solid port of components/separator/react/horizontal.tsx (separator-horizontal): the same
// props and visible behaviour, using @bevelo/solid.
import { Separator } from "@bevelo/solid";

/** A semantic separator: it has a role and the name the host gives it. */
export function Example() {
  return (
    <div class="stack">
      <p>Above the line: the first block of content.</p>
      <Separator label="Section break" />
      <p>Below the line: the next block of content.</p>
    </div>
  );
}
