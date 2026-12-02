import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vite-plus/test";
import { ImageCropper } from "../src/index";

describe("image cropper", () => {
  it("capability(image-cropper.id) puts the host's id on the cropper root", () => {
    const wrapper = mount(ImageCropper, { props: { src: "data:image/png;base64,AA==", id: "avatar-crop" } as never });
    const root = wrapper.get("[data-slot='image-cropper']");
    expect(root.attributes("id")).toBe("avatar-crop");
    wrapper.unmount();
  });
});
