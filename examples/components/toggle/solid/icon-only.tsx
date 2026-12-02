// The Solid port of components/toggle/react/icon-only.tsx (toggle-icon-only): the same
// props and visible behaviour, using @bevelo/solid.
import { Toggle } from "@bevelo/solid";

const star = [{ tag: "span" as const, children: ["★"] }];

/** Icon-only: the glyph's text is the name, so a text glyph works. */
export function Example() {
  return <Toggle icon={star} />;
}
