import { flush } from "@bevelo/core";
import { describe, expect, it } from "vite-plus/test";
import { UiImageCropperElement } from "../src/elements/image-cropper";

describe("bevelo-image-cropper", () => {
  it("capability(image-cropper.id) keeps the host's id on the element", () => {
    const element = new UiImageCropperElement();
    element.setAttribute("src", "data:image/png;base64,AA==");
    element.id = "avatar-crop";
    document.body.append(element);
    flush();
    expect(document.getElementById("avatar-crop")).toBe(element);
    expect(element.querySelector("[data-slot='image-cropper']")).not.toBeNull();
    element.remove();
  });
});
