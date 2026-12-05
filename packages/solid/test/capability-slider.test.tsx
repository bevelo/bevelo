// What Slider offers beyond its primitive's options, on Solid.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Slider, SliderControl, SliderThumb, SliderTrack, createSliderController } from "../src/slider";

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

describe("capability parity: Solid Slider", () => {
  it("capability(slider.controller) sets, reads and focuses through the controller", () => {
    const onChange = vi.fn();
    const controller = createSliderController();
    const view = renderView(() => <Slider label="Volume" onChange={onChange} controller={controller} />);
    const api = () => controller;

    api().setValue(40);
    
    expect(onChange).toHaveBeenLastCalledWith(40, expect.objectContaining({ reason: "imperative" }));
    expect(api().getValue()).toBe(40);
    expect(view.querySelector<HTMLInputElement>("input[type='range']")?.value).toBe("40");
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("input[type='range']"));

  });

  it("capability(slider.controller) focuses a composed thumb", () => {
    const controller = createSliderController();
    const view = renderView(() => (
      <Slider defaultValue={[20, 80]} controller={controller}>
        <SliderControl>
          <SliderTrack>
            <SliderThumb index={0} aria-label="Minimum" />
            <SliderThumb index={1} aria-label="Maximum" />
          </SliderTrack>
        </SliderControl>
      </Slider>
    ));
    controller.focus(1);
    expect(document.activeElement).toBe(view.querySelectorAll("input[type='range']")[1]);
  });

  it("capability(slider.form) joins the hidden carrier to a form elsewhere", () => {
    const view = renderView(() => <Slider label="Volume" name="volume" form="settings" defaultValue={30} />);
    const carrier = view.querySelector("input[type='hidden']") as HTMLInputElement;
    expect(carrier.getAttribute("form")).toBe("settings");
    expect(carrier.name).toBe("volume");
  });

  it("capability(slider.thumbContent) renders SliderThumb children from the thumb's state", () => {
    const view = renderView(() => (
      <Slider label="Volume" defaultValue={30}>
        <SliderControl>
          <SliderTrack>
            <SliderThumb>{(state: Record<string, unknown>) => `${String(state["thumbValue"])}%`}</SliderThumb>
          </SliderTrack>
        </SliderControl>
      </Slider>
    ));
    expect(view.querySelector("[data-part='thumb']")?.textContent).toBe("30%");
  });
});
