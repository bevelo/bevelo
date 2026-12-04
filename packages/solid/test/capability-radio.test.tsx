// What Radio offers beyond its primitive's options, on Solid.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Radio, createRadioGroupController } from "../src/radio";

let dispose: (() => void) | undefined;
const items = [{ value: "s", label: "Small" }, { value: "l", label: "Large" }];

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

describe("capability parity: Solid Radio", () => {
  it("capability(radio.controller) chooses and clears through the controller", () => {
    const onChange = vi.fn();
    const controller = createRadioGroupController();
    const view = renderView(() => <Radio label="Size" items={items} onChange={onChange} controller={controller} />);
    const api = () => controller;

    api().setValue("l");
    
    expect(onChange).toHaveBeenLastCalledWith("l", expect.objectContaining({ reason: expect.any(String) }));
    expect(api().value()).toBe("l");
    expect(view.querySelectorAll("[role='radio']")[1]?.getAttribute("aria-checked")).toBe("true");

  });

  it("capability(radio.form) joins every hidden radio to a form elsewhere", () => {
    const view = renderView(() => <Radio label="Size" items={items} name="size" form="order" />);

    const carriers = [...view.querySelectorAll("input[type='radio']")] as HTMLInputElement[];
    expect(carriers).toHaveLength(2);
    expect(carriers.map((carrier) => carrier.getAttribute("form"))).toEqual(["order", "order"]);

  });

  it("capability(radio.itemContent) renders each radio's content from the item function", () => {
    const view = renderView(() => <Radio label="Size" items={items} item={(item) => `${item.label}!`} />);

    expect([...view.querySelectorAll("[data-label]")].map((text) => text.textContent)).toEqual(["Small!", "Large!"]);
  });
});
