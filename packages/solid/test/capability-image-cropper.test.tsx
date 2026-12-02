import { render } from "solid-js/web";
import { describe, expect, it } from "vite-plus/test";
import { ImageCropper } from "../src/index";

describe("image cropper", () => {
  it("capability(image-cropper.id) puts the host's id on the cropper root", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const dispose = render(() => <ImageCropper src="data:image/png;base64,AA==" id="avatar-crop" />, container);
    expect(container.querySelector("[data-slot='image-cropper']")?.id).toBe("avatar-crop");
    dispose();
    container.remove();
  });
});
