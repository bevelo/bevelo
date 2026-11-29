// Server fixture for the strict sortable composition. The suite's own transform
// generates DOM code; the throwaway Vite server compiles this file for SSR.

import { renderToString } from "solid-js/web";
import {
  SortableStrictInstructions,
  SortableStrictItem,
  SortableStrictRoot,
} from "../src/sortable-strict";

export function renderSortableStrict(): string {
  return renderToString(() => (
    <SortableStrictRoot items={["a", "b"]} label="Sections" id="sections">
      <SortableStrictInstructions />
      <SortableStrictItem index={0}>Row a</SortableStrictItem>
      <SortableStrictItem index={1}>Row b</SortableStrictItem>
    </SortableStrictRoot>
  ));
}
