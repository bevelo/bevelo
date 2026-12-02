import { describe, expect, it, vi } from "vite-plus/test";
import { imageCropperPrimitive } from "../src/primitives/image-cropper";

describe("image-cropper primitive: the reported value", () => {
  it("reports the zoom a gesture applies while the host controls zoom", () => {
    const onChange = vi.fn();
    const instance = imageCropperPrimitive({ src: "a.png", zoom: 1, maxZoom: 3, onChange });
    instance.api.zoomTo(2);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 2 }));
    expect(instance.get().zoom).not.toBe(2);

    // A host that binds the value writes the report back, and the next gesture
    // starts from it.
    instance.update({ zoom: onChange.mock.lastCall![0].zoom });
    instance.api.zoomBy(0.5);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 2.5 }));
    instance.dispose();
  });

  it("reports the reset value to a controlled host", () => {
    const onChange = vi.fn();
    const instance = imageCropperPrimitive({ src: "a.png", zoom: 2, maxZoom: 3, onChange });
    instance.api.reset();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 1, offsetX: 0, offsetY: 0 }));
    instance.dispose();
  });
});
