// Server fixture for the strict board composition. The suite's own transform
// generates DOM code; the throwaway Vite server compiles this file for SSR.

import { renderToString } from "solid-js/web";
import {
  SortableBoardStrictContainer,
  SortableBoardStrictInstructions,
  SortableBoardStrictItem,
  SortableBoardStrictRoot,
} from "../src/sortable-board-strict";

export function renderSortableBoardStrict(): string {
  return renderToString(() => (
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
    </SortableBoardStrictRoot>
  ));
}
