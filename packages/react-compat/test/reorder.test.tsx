/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Reorder } from "../src/motion";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}

describe("Motion Reorder", () => {
  it("renders Group and Item with arbitrary item children", () => {
    const host = mount(
      <Reorder.Group as="ul" values={["a", "b"]} onReorder={() => undefined}>
        <Reorder.Item value="a"><span>A</span><svg /></Reorder.Item>
        <Reorder.Item value="b"><span>B</span></Reorder.Item>
      </Reorder.Group>,
    );
    expect([...host.querySelectorAll("li")].map((item) => item.textContent)).toEqual(["A", "B"]);
    expect(host.querySelector("li span")?.textContent).toBe("A");
  });

  it("supports numeric and object values without exposing them as DOM ids", () => {
    const objects = [{ id: 1 }, { id: 2 }];
    const host = mount(
      <>
        <Reorder.Group as="div" axis="xy" values={[1, 2]} onReorder={() => undefined}>
          {[1, 2].map((item) => <Reorder.Item as="div" value={item} key={item}>{item}</Reorder.Item>)}
        </Reorder.Group>
        <Reorder.Group as="div" values={objects} onReorder={() => undefined}>
          {objects.map((item) => <Reorder.Item as="div" value={item} key={item.id}>{item.id}</Reorder.Item>)}
        </Reorder.Group>
      </>,
    );
    expect(host.querySelectorAll("[data-reorder-group]")).toHaveLength(2);
    expect(host.querySelector("[data-reorder-group]")?.textContent).toBe("12");
    expect(host.lastElementChild?.textContent).toBe("12");
    expect(host.querySelector('[id="[object Object]"]')).toBeNull();
  });
});
