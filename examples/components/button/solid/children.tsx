// The Solid port of components/button/react/children.tsx (button-children): the same
// props and visible behaviour, using @bevelo/solid.
import { Button } from "@bevelo/solid";

/** children replaces label: a description object and a string child. */
export function Example() {
  const content = [{ tag: "strong", children: ["Publish"] }, " all changes"];
  return (
    <div class="row">
      <Button label="Publish" children={content} />
    </div>
  );
}
