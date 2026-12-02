// @vitest-environment node

// A sortable composition renders on a server with no document: React owns
// the markup and the primitive supplies only deterministic state and attributes.

import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import {
  SortableInstructions,
  SortableItem,
  SortableRoot,
} from "../src/sortable-root";

describe("SortableRoot server rendering", () => {
  it("renders the composed rows with no DOM", () => {
    const html = renderToString(
      <SortableRoot items={["a", "b"]} label="Sections" id="sections">
        <SortableInstructions />
        <SortableItem index={0}>Row a</SortableItem>
        <SortableItem index={1}>Row b</SortableItem>
      </SortableRoot>,
    );
    expect(html).toContain('role="list"');
    expect(html).toContain('aria-label="Sections"');
    expect(html).toContain('id="sections-instructions"');
    expect(html).toContain('data-id="a"');
    expect(html).toContain('data-id="b"');
    expect(html).toContain('tabindex="0"');
  });
});
