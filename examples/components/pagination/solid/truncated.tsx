// The Solid port of components/pagination/react/truncated.tsx (pagination-truncated): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Pagination } from "@bevelo/solid";

/** Twenty-four pages: first and last stay, one neighbour each side, gaps ellipsize. */
export function Example() {
  const [page, setPage] = createSignal(12);
  return (
    <div class="stack">
      <Pagination page={page()} pageCount={24} onChange={setPage} />
      <p class="muted">
        siblingCount defaults to 1; the range is a pure function of page, pageCount and
        siblingCount.
      </p>
    </div>
  );
}
