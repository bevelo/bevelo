// The colour picker's space, gamut and read-only options while it is mounted.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaThumb,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from "../src/color-picker";
import type { ColorPickerProps } from "../src/color-picker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  document.body.replaceChildren();
});

function mount(node: ReactNode): (next: ReactNode) => void {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = (next: ReactNode): void => act(() => root.render(next));
  render(node);
  unmount = () => act(() => root.unmount());
  return render;
}

const picker = (props: ColorPickerProps): ReactNode => (
  <ColorPicker {...props}>
    <ColorPickerArea>
      <ColorPickerAreaThumb />
    </ColorPickerArea>
    <ColorPickerSlider channel="hue">
      <ColorPickerSliderThumb />
    </ColorPickerSlider>
    <ColorPickerInput />
    <ColorPickerSwatches>
      <ColorPickerSwatchItem value="#ff0000" />
      <ColorPickerSwatchItem value="#00ff00" />
    </ColorPickerSwatches>
  </ColorPicker>
);

const field = (): HTMLInputElement => document.querySelector("[data-slot=color-picker-input]")!;
const area = (): HTMLElement => document.querySelector("[data-slot=color-picker-area]")!;
const hue = (): HTMLElement => document.querySelector("[data-slot=color-picker-slider]")!;
const key = (el: HTMLElement, name: string): void =>
  act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })));

it("keeps the colour when the space changes, and reads it in the new one", () => {
  const render = mount(picker({ defaultValue: "#3b82f6" }));
  expect(area().getAttribute("aria-valuetext")).toBe("Saturation 76%, Brightness 96%");
  render(picker({ defaultValue: "#3b82f6", space: "hsl" }));
  expect(area().getAttribute("aria-valuetext")).toBe("Saturation 91%, Lightness 60%");
  expect(field().value).toBe("#3b82f6");
  render(picker({ defaultValue: "#3b82f6", space: "oklch" }));
  expect(area().getAttribute("aria-label")).toBe("Chroma and lightness");
  expect(Number(hue().getAttribute("aria-valuenow"))).toBeCloseTo(260, -1);
  expect(field().value).toBe("#3b82f6");
});

it("writes the colour again when the gamut changes", () => {
  const render = mount(picker({ defaultValue: "#3b82f6" }));
  render(picker({ defaultValue: "#3b82f6", gamut: "p3" }));
  expect(field().value).toMatch(/^oklch\(/);
  render(picker({ defaultValue: "#3b82f6" }));
  expect(field().value).toBe("#3b82f6");
});

it.each(["p3", false] as const)("takes keys one step at a time when the host echoes a %s value", (gamut) => {
  let value = "oklch(0.7 0.2 150)";
  const onChange = vi.fn((next: string) => {
    value = next;
  });
  const node = (): ReactNode => picker({ value, gamut, space: "oklch", onChange });
  const render = mount(node());
  for (let step = 1; step <= 5; step += 1) {
    key(hue(), "ArrowRight");
    render(node());
    expect(hue().getAttribute("aria-valuenow")).toBe(String(150 + step));
  }
  expect(onChange).toHaveBeenCalledTimes(5);
});

it("draws every hue on the hue track of a grey colour", () => {
  mount(picker({ defaultValue: "#808080" }));
  expect(hue().getAttribute("style")).toMatch(/hsl\(120 100% 50%\)|rgb\(0, 255, 0\)/);
});

it.each([false, true])("moves between presets from the chosen one (read-only: %s)", (readOnly) => {
  mount(picker({ defaultValue: "#ff0000", readOnly }));
  const [first, second] = [...document.querySelectorAll<HTMLElement>("[role=option]")];
  act(() => first!.focus());
  key(first!, "ArrowRight");
  expect(document.activeElement).toBe(second);
  expect(second!.tabIndex).toBe(0);
  expect(first!.tabIndex).toBe(-1);
  key(second!, "ArrowLeft");
  expect(document.activeElement).toBe(first);
});

it("changes nothing by press, key or preset while read-only", () => {
  const onChange = vi.fn();
  mount(picker({ defaultValue: "#ff0000", readOnly: true, onChange }));
  const [first, second] = [...document.querySelectorAll<HTMLElement>("[role=option]")];
  act(() => second!.click());
  key(area(), "ArrowLeft");
  expect(onChange).not.toHaveBeenCalled();
  expect(first!.getAttribute("aria-selected")).toBe("true");
});
