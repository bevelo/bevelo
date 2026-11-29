// @vitest-environment node

// A strict board composition renders on a server with no document: React owns
// the markup and the primitive supplies only deterministic state and attributes.

import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import {
  SortableBoardStrictContainer,
  SortableBoardStrictInstructions,
  SortableBoardStrictItem,
  SortableBoardStrictRoot,
} from "../src/sortable-board-strict";

describe("SortableBoardStrict server rendering", () => {
  it("renders composed containers and rows with no DOM", () => {
    const html = renderToString(
      <SortableBoardStrictRoot
        containers={[{ id: "left", items: ["a", "b"] }, { id: "right", items: ["c"] }]}
        label="Board"
        id="board"
      >
        <SortableBoardStrictInstructions />
        <SortableBoardStrictContainer containerId="left">
          <SortableBoardStrictItem containerId="left" index={0}>Card a</SortableBoardStrictItem>
          <SortableBoardStrictItem containerId="left" index={1}>Card b</SortableBoardStrictItem>
        </SortableBoardStrictContainer>
        <SortableBoardStrictContainer containerId="right">
          <SortableBoardStrictItem containerId="right" index={0}>Card c</SortableBoardStrictItem>
        </SortableBoardStrictContainer>
      </SortableBoardStrictRoot>,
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
