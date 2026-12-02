// The Solid port of components/avatar/react/image.tsx (avatar-image): the same
// props and visible behaviour, using @bevelo/solid.
import { Avatar } from "@bevelo/solid";

// An inline SVG so the example does not depend on the network or on a file.
const portrait =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%234b6cb0'/%3E%3Ccircle cx='32' cy='24' r='12' fill='%23ffffff'/%3E%3C/svg%3E";

/** When name labels the avatar the image is decorative; alt="" keeps it that way. */
export function Example() {
  return (
    <div class="row">
      <Avatar src={portrait} name="Ada Lovelace" alt="" size="md" />
    </div>
  );
}
