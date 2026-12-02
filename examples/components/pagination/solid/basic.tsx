// The Solid port of components/pagination/react/basic.tsx (pagination-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Pagination } from "@bevelo/solid";

/** Controlled: the host owns the page, every request is already clamped. */
export function Example() {
  const [page, setPage] = createSignal(3);
  return (
    <div class="stack">
      <Pagination page={page()} pageCount={8} onChange={setPage} />
      <p data-log>page: {page()}</p>
    </div>
  );
}
