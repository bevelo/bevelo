// The Solid port of components/avatar/react/initials.tsx (avatar-initials): the same
// props and visible behaviour, using @bevelo/solid.
import { Avatar } from "@bevelo/solid";

/** No src: initials are the fallback, derived from the name. */
export function Example() {
  return (
    <div class="row">
      <Avatar name="Ada Lovelace" />
      <Avatar name="Grace Brewster Hopper" />
      <Avatar name="Prince" />
    </div>
  );
}
