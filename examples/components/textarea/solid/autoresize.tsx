// The Solid port of components/textarea/react/autoresize.tsx (textarea-autoresize): the same
// props and visible behaviour, using @bevelo/solid.
import { Textarea } from "@bevelo/solid";

/** autoResize: the box grows with the text and shrinks when it is deleted. */
export function Example() {
  return (
    <div class="stack">
      <Textarea
        label="What changed?"
        placeholder="Start typing; the box follows the text."
        rows={1}
        autoResize
      />
      <p class="muted">
        rows still sets the attribute, but the measured height overwrites it as soon as the
        field is fitted.
      </p>
    </div>
  );
}
