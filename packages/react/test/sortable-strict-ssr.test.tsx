// @vitest-environment node

// A strict sortable composition renders on a server with no document: React owns
// the markup and the primitive supplies only deterministic state and attributes.

import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import {
  SortableStrictInstructions,
  SortableStrictItem,
  SortableStrictRoot,
} from "../src/sortable-strict";

describe("SortableStrict server rendering", () => {
  it("renders the composed rows with no DOM", () => {
    const html = renderToString(
      <SortableStrictRoot items={["a", "b"]} label="Sections" id="sections">
        <SortableStrictInstructions />
        <SortableStrictItem index={0}>Row a</SortableStrictItem>
        <SortableStrictItem index={1}>Row b</SortableStrictItem>
      </SortableStrictRoot>,
    );
    expect(html).toContain('role="list"');
    expect(html).toContain('aria-label="Sections"');
    expect(html).toContain('id="sections-instructions"');
    expect(html).toContain('data-id="a"');
    expect(html).toContain('data-id="b"');
    expect(html).toContain('tabindex="0"');
  });
});
