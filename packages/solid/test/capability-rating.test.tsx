// What Rating offers beyond its primitive's options, on Solid.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Rating, createRatingController } from "../src/rating";

let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

describe("capability parity: Solid Rating", () => {
  it("capability(rating.controller) sets, previews, clears and focuses through the controller", () => {
    const onChange = vi.fn();
    const controller = createRatingController();
    const view = renderView(() => <Rating onChange={onChange} controller={controller} />);
    const api = () => controller;

    api().setValue(3);
    
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(api().getValue()).toBe(3);
    expect(view.querySelector("[role='slider']")?.getAttribute("aria-valuenow")).toBe("3");
    api().preview(1);
    
    api().preview(null);
    api().setValue(null);
    
    expect(api().getValue()).toBe(0);
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("[role='slider']"));

  });

  it("capability(rating.starContent) renders each star from the star function", () => {
    const view = renderView(() => <Rating value={2} max={3} star={(star) => (star.state === "filled" ? "on" : "off")} />);

    const stars = view.querySelectorAll("[data-part='star']");
    expect(stars).toHaveLength(3);
    expect([...stars].map((star) => star.textContent)).toEqual(["on", "on", "off"]);

  });
});
