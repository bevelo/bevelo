// The Solid port of components/virtual-list/react/basic.tsx (virtual-list-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { VirtualList } from "@bevelo/solid";

/** The scroller renders a window of 1000 rows; renderRow fills the visible ones. */
export function Example() {
  return (
    <div class="stack">
      <VirtualList
        label="Invoices"
        count={1000}
        itemSize={28}
        height={200}
        renderRow={(index) => ["Invoice " + (index + 1)]}
      />
      <p class="muted" data-log>
        rendered window: measured through the instance api, which no adapter exposes
      </p>
    </div>
  );
}
