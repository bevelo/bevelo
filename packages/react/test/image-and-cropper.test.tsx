import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Image, cropImage } from "../src/image";
import {
  ImageCropper,
  ImageCropperFlip,
  ImageCropperGrid,
  ImageCropperHandle,
  ImageCropperImage,
  ImageCropperRotate,
  ImageCropperSelection,
  ImageCropperViewport,
  ImageCropperZoom,
  createImageCropperController,
} from "../src/image-cropper";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mounts: Array<() => void> = [];

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  const unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  mounts.push(unmount);
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)), unmount };
}

afterEach(() => {
  for (const unmount of Array.from(mounts)) unmount();
  mounts = [];
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("Image", () => {
  it("renders picture and transitions load/error fallback states", () => {
    const onStatusChange = vi.fn();
    const view = render(
      <Image
        src="/photo.jpg"
        alt="Sample photo"
        width={200}
        height={100}
        fit="cover"
        loading
        srcset="/photo@2x.jpg 2x"
        sizes="100vw"
        fallback={<span data-fb>Missing</span>}
        onStatusChange={onStatusChange}
      />,
    );
    const img = view.container.querySelector("img")!;
    expect(img).not.toBeNull();
    expect(img.getAttribute("alt")).toBe("Sample photo");

    act(() => {
      img.dispatchEvent(new Event("load"));
    });
    expect(onStatusChange).toHaveBeenCalledWith("loaded");

    act(() => {
      img.dispatchEvent(new Event("error"));
    });
    expect(onStatusChange).toHaveBeenCalledWith("error");
    expect(view.container.querySelector("[data-fb]")?.textContent).toBe("Missing");

    // Controlled status + alt fallback when fallback prop is omitted
    const view2 = render(<Image src="/broken.jpg" alt="Alt fallback" status="error" />);
    expect(view2.container.textContent).toContain("Alt fallback");
  });

  it("cropImage crops canvas elements (including circle clip) and handles missing context", async () => {
    const srcCanvas = document.createElement("canvas");
    srcCanvas.width = 40;
    srcCanvas.height = 20;

    const fakeCtx = {
      beginPath: vi.fn(),
      arc: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = origCreate(tag);
      if (tag === "canvas") {
        (el as HTMLCanvasElement).getContext = (() => fakeCtx) as never;
        (el as HTMLCanvasElement).toBlob = (cb) => cb(new Blob(["ok"], { type: "image/png" }));
      }
      return el;
    });

    const blob = await cropImage(srcCanvas, { crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } }, { shape: "circle", width: 20 });
    expect(blob.size).toBe(2);
    expect(fakeCtx.clip).toHaveBeenCalledTimes(1);

    const blobH = await cropImage(srcCanvas, { x: 0, y: 0, width: 1, height: 1 }, { height: 10 });
    expect(blobH.size).toBe(2);

    const zeroCanvas = origCreate("canvas");
    zeroCanvas.width = 0;
    zeroCanvas.height = 0;
    const empty = await cropImage(zeroCanvas, { x: 0, y: 0, width: 1, height: 1 });
    expect(empty.size).toBe(0);
  });
});

describe("ImageCropper", () => {
  it("renders convenience mode and exercises controller API", () => {
    const controller = createImageCropperController();
    const onChange = vi.fn();
    const view = render(
      <ImageCropper
        src="/avatar.jpg"
        label="Avatar"
        aspect={1}
        mode="box"
        shape="circle"
        maxZoom={3}
        defaultCrop={{ x: 0.1, y: 0.1, width: 0.8, height: 0.8 }}
        onChange={onChange}
        controller={controller}
      />,
    );
    expect(view.container.querySelector('[data-part="viewport"]')).not.toBeNull();
    expect(view.container.querySelectorAll('[data-part="handle"]')).toHaveLength(8);
    expect(controller.crop()).toBeDefined();

    act(() => {
      controller.measure({ width: 200, height: 200 }, { width: 400, height: 400 });
      controller.rotate("imperative");
      controller.flip("imperative");
      controller.zoomTo(2, "imperative");
      controller.reset();
    });
    expect(onChange).toHaveBeenCalled();
  });

  it("renders composed parts and rejects parts outside <ImageCropper>", () => {
    render(
      <ImageCropper src="/avatar.jpg" label="Custom">
        <ImageCropperViewport>
          <ImageCropperImage />
          <ImageCropperGrid />
          <ImageCropperSelection />
          <ImageCropperHandle position="se" />
        </ImageCropperViewport>
        <ImageCropperZoom />
        <ImageCropperRotate>Turn</ImageCropperRotate>
        <ImageCropperFlip>Mirror</ImageCropperFlip>
      </ImageCropper>,
    );
    expect(document.querySelector('[data-part="rotate"]')?.textContent).toBe("Turn");
    expect(document.querySelector('[data-part="flip"]')?.textContent).toBe("Mirror");

    expect(() => render(<ImageCropperZoom />)).toThrow(/must be rendered inside <ImageCropper>/);
  });
});
