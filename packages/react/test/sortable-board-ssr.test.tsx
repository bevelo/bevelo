// @vitest-environment node

// A board composition renders on a server with no document: React owns
// the markup and the primitive supplies only deterministic state and attributes.

import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import {
  SortableBoardContainer,
  SortableBoardInstructions,
  SortableBoardItem,
  SortableBoardRoot,
} from "../src/sortable-board";

describe("SortableBoard server rendering", () => {
  it("renders composed containers and rows with no DOM", () => {
    const html = renderToString(
      <SortableBoardRoot
        containers={[{ id: "left", items: ["a", "b"] }, { id: "right", items: ["c"] }]}
        label="Board"
        id="board"
      >
        <SortableBoardInstructions />
        <SortableBoardContainer containerId="left">
          <SortableBoardItem containerId="left" index={0}>Card a</SortableBoardItem>
          <SortableBoardItem containerId="left" index={1}>Card b</SortableBoardItem>
        </SortableBoardContainer>
        <SortableBoardContainer containerId="right">
          <SortableBoardItem containerId="right" index={0}>Card c</SortableBoardItem>
        </SortableBoardContainer>
      </SortableBoardRoot>,
    );
    expect(html).toContain('aria-label="Board"');
    expect(html).toContain('id="board-instructions"');
    expect(html).toContain('data-container-id="left"');
    expect(html).toContain('data-container-id="right"');
    expect(html).toContain('data-id="a"');
    expect(html).toContain('data-id="c"');
    expect(html).toContain('tabindex="0"');
  });
});
