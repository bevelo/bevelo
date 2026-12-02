// The Solid port of components/pagination/react/siblings.tsx (pagination-siblings): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Pagination } from "@bevelo/solid";

/** siblingCount 0 and 2 on the same page count: neighbours on each side. */
export function Example() {
  const [narrow, setNarrow] = createSignal(15);
  const [wide, setWide] = createSignal(15);
  return (
    <div class="stack">
      <Pagination page={narrow()} pageCount={30} siblingCount={0} onChange={setNarrow} />
      <Pagination page={wide()} pageCount={30} siblingCount={2} onChange={setWide} />
    </div>
  );
}
