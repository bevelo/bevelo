import { flushSync, mount, unmount } from "svelte";
import { describe, expect, it } from "vite-plus/test";
import ImageCropper from "../src/image-cropper.svelte";

describe("image cropper", () => {
  it("capability(image-cropper.id) puts the host's id on the cropper root", async () => {
    const target = document.createElement("div");
    document.body.append(target);
    const app = mount(ImageCropper, { target, props: { src: "data:image/png;base64,AA==", id: "avatar-crop" } });
    flushSync();
    expect(target.querySelector("[data-slot='image-cropper']")?.id).toBe("avatar-crop");
    await unmount(app);
    target.remove();
  });
});
