// The Solid port of components/avatar/react/broken-source.tsx (avatar-broken-source): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Avatar } from "@bevelo/solid";

/** A source that cannot load lands on error and shows the initials. */
export function Example() {
  const [status, setStatus] = createSignal("loading");
  return (
    <div class="stack">
      <div class="row">
        <Avatar
          src="/a-file-that-is-not-there.png"
          name="Mira Patel"
          onStatusChange={setStatus}
        />
        <p data-log>image status: {status()}</p>
      </div>
      <p class="muted">On a successful image the same log would read loaded.</p>
    </div>
  );
}
