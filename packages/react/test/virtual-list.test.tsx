// The row-renderer seam: a callback prop that returns content is converted by a
// declared converter, the same way a children prop is converted by its schema.

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vite-plus/test";
import { VirtualList } from "../src/virtual-list";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  container = undefined;
});

it("renders JSX rows through renderRow", () => {
  const view = render(
    <VirtualList
      count={100}
      itemSize={20}
      height={200}
      label="Rows"
      renderRow={(index) => <span data-cell={index}>Row {index}</span>}
    />,
  );
  const row = view.container.querySelector("[data-cell]") as HTMLElement;
  expect(row).toBeTruthy();
  expect(row.textContent).toBe("Row " + row.dataset["cell"]);
  expect(row.tagName).toBe("SPAN");
  view.unmount();
});

it("accepts a description-returning renderRow unchanged", () => {
  const view = render(
    <VirtualList
      count={10}
      itemSize={20}
      height={100}
      label="Rows"
      renderRow={(index) => [{ tag: "b", children: ["#" + index] }]}
    />,
  );
  const bold = view.container.querySelector("b") as HTMLElement;
  expect(bold.textContent).toBe("#" + bold.textContent!.slice(1));
  view.unmount();
});
