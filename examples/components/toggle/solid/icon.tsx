// The Solid port of components/toggle/react/icon.tsx (toggle-icon): the same
// props and visible behaviour, using @bevelo/solid.
import { Toggle } from "@bevelo/solid";

const bold = [{ tag: "span" as const, children: ["B"] }];
const italic = [{ tag: "span" as const, children: ["I"] }];

/** icon before the label: aria-hidden decoration, the label names the button. */
export function Example() {
  return (
    <div class="row">
      <Toggle label="Bold" icon={bold} />
      <Toggle label="Italic" icon={italic} />
    </div>
  );
}
