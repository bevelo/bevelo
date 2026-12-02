// The Solid port of components/pagination/react/disabled.tsx (pagination-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Pagination } from "@bevelo/solid";

/** disabled: one landmark, every control disabled, no tab stop remains. */
export function Example() {
  return (
    <div class="stack">
      <Pagination page={3} pageCount={10} disabled />
      <p class="muted">The nav carries aria-disabled and data-disabled.</p>
    </div>
  );
}
