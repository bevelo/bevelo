// The Solid port of components/pagination/react/clamped.tsx (pagination-clamped): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Pagination } from "@bevelo/solid";

/** page=999 on five pages renders page 5; the first press reports 5 back. */
export function Example() {
  const [page, setPage] = createSignal(999);
  return (
    <div class="stack">
      <Pagination page={page()} pageCount={5} onChange={setPage} />
      <p data-log>page held by the host: {page()}</p>
    </div>
  );
}
