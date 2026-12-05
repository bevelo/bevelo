import { describe, expect, it, vi } from "vite-plus/test";
import { sliderPrimitive } from "../src/primitives/slider";
import { keyTarget, placeThumb, settleValues, sliderRange, thumbForPress } from "../src/primitives/slider-logic";

const attrs = (instance: ReturnType<typeof sliderPrimitive>, name: string, index?: number) =>
  instance.part(name, index)?.attrs ?? {};

describe("slider primitive: structure", () => {
  it("renders a group whose thumbs hold native range inputs", () => {
    const slider = sliderPrimitive({ defaultValue: 50, label: "Volume" });
    expect(attrs(slider, "root")).toMatchObject({ role: "group", "data-slot": "slider" });
    expect(attrs(slider, "thumb-input", 0)).toMatchObject({
      type: "range",
      min: 0,
      max: 100,
      step: 1,
      value: "50",
      "aria-label": "Volume",
      "aria-valuetext": "50",
    });
    expect(attrs(slider, "thumb", 0)["data-index"]).toBe(0);
  });

  it("names a range's group and leaves each thumb to its own label", () => {
    const slider = sliderPrimitive({ defaultValue: [20, 80], label: "Price" });
    expect(attrs(slider, "root")["aria-label"]).toBe("Price");
    expect(attrs(slider, "thumb-input", 0)["aria-label"]).toBeUndefined();
  });

  it("ends each range thumb's own range at its neighbour", () => {
    const slider = sliderPrimitive({ defaultValue: [20, 80], minStepsBetweenThumbs: 5 });
    expect(attrs(slider, "thumb-input", 0)).toMatchObject({ min: 0, max: 75 });
    expect(attrs(slider, "thumb-input", 1)).toMatchObject({ min: 25, max: 100 });
  });

  it("fills between a range's thumbs", () => {
    const slider = sliderPrimitive({ defaultValue: [20, 80] });
    expect(String(attrs(slider, "fill")["style"])).toContain("inset-inline-start: 20%; width: 60%;");
  });

  it("formats the value in the format and the locale", () => {
    const slider = sliderPrimitive({
      defaultValue: [20, 80],
      format: { style: "currency", currency: "EUR" },
      locale: "de-DE",
    });
    expect(String(attrs(slider, "thumb-input", 0)["aria-valuetext"])).toMatch(/^20,00\s€$/);
    expect(String(slider.part("value")?.state["text"])).toMatch(/^20,00\s€ – 80,00\s€$/);
  });

  it("submits a single value as a number and a range as start/end", () => {
    expect(sliderPrimitive({ name: "volume", defaultValue: 50 }).part("input")?.attrs["value"]).toBe("50");
    expect(sliderPrimitive({ name: "price", defaultValue: [20, 80] }).part("input")?.attrs["value"]).toBe("20/80");
    expect(sliderPrimitive({ defaultValue: 50 }).part("input")).toBeUndefined();
  });

  it("gives the first thumb's input the id it is asked for", () => {
    const slider = sliderPrimitive({ defaultValue: [20, 80], inputId: "field-1" });
    expect(attrs(slider, "thumb-input", 0)["id"]).toBe("field-1");
    expect(String(attrs(slider, "thumb-input", 1)["id"])).toMatch(/-thumb-1$/);
  });
});

describe("slider primitive: keys", () => {
  it("steps, pages and jumps, committing once when the key comes up", () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    const slider = sliderPrimitive({ defaultValue: 50, onChange, onCommit });
    slider.api.keyDown(0, { key: "ArrowRight" });
    slider.api.keyDown(0, { key: "ArrowRight" });
    expect(slider.api.value).toBe(52);
    expect(onCommit).not.toHaveBeenCalled();
    expect(slider.api.commitKeys()).toBe(true);
    expect(onCommit).toHaveBeenCalledWith(52, expect.objectContaining({ reason: "step-key", thumb: 0 }));
    slider.api.keyDown(0, { key: "PageDown" });
    expect(slider.api.value).toBe(42);
    slider.api.keyDown(0, { key: "End" });
    expect(slider.api.value).toBe(100);
    expect(onChange).toHaveBeenLastCalledWith(100, expect.objectContaining({ reason: "step-key", thumb: 0 }));
  });

  it("keeps the value when the host cancels the change", () => {
    const slider = sliderPrimitive({
      defaultValue: 50,
      onChange: (_value, details) => details.cancel(),
    });
    slider.api.keyDown(0, { key: "ArrowRight" });
    expect(slider.api.value).toBe(50);
    expect(slider.api.commitKeys()).toBe(false);
  });

  it("reports a controlled step without writing it", () => {
    const onChange = vi.fn();
    const slider = sliderPrimitive({ value: 50, onChange });
    slider.api.keyDown(0, { key: "ArrowUp" });
    expect(onChange).toHaveBeenCalledWith(51, expect.anything());
    expect(slider.api.value).toBe(50);
  });

  it("claims its keys but changes nothing while read-only", () => {
    const slider = sliderPrimitive({ defaultValue: 50, readOnly: true });
    expect(slider.api.keyDown(0, { key: "ArrowRight" })).toEqual({ handled: true, changed: false });
    expect(slider.api.value).toBe(50);
  });

  it("swaps Left and Right right to left, but not on a vertical slider", () => {
    const range = sliderRange({});
    const limits = { lower: 0, upper: 100 };
    expect(keyTarget({ key: "ArrowLeft", rtl: true }, 50, limits, range)).toBe(51);
    expect(keyTarget({ key: "ArrowRight", rtl: true, orientation: "vertical" }, 50, limits, range)).toBe(51);
    expect(keyTarget({ key: "ArrowUp", shiftKey: true }, 50, limits, range)).toBe(60);
    expect(keyTarget({ key: "a" }, 50, limits, range)).toBeNull();
  });
});

describe("slider primitive: pointer", () => {
  it("moves the nearest thumb on a track press and commits when the press ends", () => {
    const onCommit = vi.fn();
    const slider = sliderPrimitive({ defaultValue: [20, 80], onCommit });
    expect(slider.api.begin({ value: 70, thumb: null })).toEqual({ focus: 1, changed: true });
    expect(slider.api.dragging).toBe(true);
    slider.api.move(60);
    expect(slider.api.value).toEqual([20, 60]);
    expect(slider.api.end()).toBe(true);
    expect(onCommit).toHaveBeenCalledWith([20, 60], expect.objectContaining({ reason: "drag", thumb: 1 }));
  });

  it("keeps a grabbed thumb's offset, so a press on it moves nothing", () => {
    const slider = sliderPrimitive({ defaultValue: 50 });
    expect(slider.api.begin({ value: 52, thumb: 0 })).toEqual({ focus: 0, changed: false });
    slider.api.move(62);
    expect(slider.api.value).toBe(60);
    slider.api.end();
  });

  it("lets the first move pick a thumb from a stack", () => {
    const slider = sliderPrimitive({ defaultValue: [50, 50] });
    slider.api.begin({ value: 50, thumb: 1 });
    expect(slider.api.move(40)).toEqual({ focus: 0, changed: true });
    expect(slider.api.value).toEqual([40, 50]);
  });

  it("commits nothing for a press that did not move", () => {
    const onCommit = vi.fn();
    const slider = sliderPrimitive({ defaultValue: 50, onCommit });
    slider.api.begin({ value: 50, thumb: 0 });
    expect(slider.api.end()).toBe(false);
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe("slider primitive: other writes", () => {
  it("commits a screen reader's adjustment at once", () => {
    const onCommit = vi.fn();
    const slider = sliderPrimitive({ defaultValue: 50, onCommit });
    slider.api.adjust(0, 70);
    expect(onCommit).toHaveBeenCalledWith(70, expect.objectContaining({ reason: "accessibility-adjust" }));
  });

  it("returns to the default on reset", () => {
    const slider = sliderPrimitive({ defaultValue: [20, 80] });
    slider.api.setValue([10, 90]);
    slider.api.reset();
    expect(slider.api.value).toEqual([20, 80]);
  });

  it("sorts, snaps and spaces values from outside", () => {
    expect(settleValues([80, 20.4], sliderRange({}))).toEqual([20, 80]);
    expect(settleValues([50, 50], sliderRange({ minStepsBetweenThumbs: 2 }))).toEqual([48, 50]);
    expect(placeThumb([20, 80], 0, 95, sliderRange({}))).toEqual([80, 80]);
    expect(thumbForPress([50, 50], 30)).toEqual({ index: 0, stack: [0, 1] });
  });

  it("restores an agent's earlier value", () => {
    const slider = sliderPrimitive({ defaultValue: [20, 80] });
    const contract = slider.agentConfig?.contract?.({ api: slider.api, get: () => slider.get() });
    expect(contract?.state()).toBe("20/80");
    expect(contract?.restore("30/70")).toBe(true);
    expect(slider.api.value).toEqual([30, 70]);
  });
});
