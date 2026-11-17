import { Image } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "image",
  title: "Image",
  description:
    "An image with the loading behaviour a page needs: a reserved box from width and height, lazy loading that the browser can honour, and a srcset it will not under-resolve. The alt text is required by contract, because an image with no alt is either decorative (and should be marked so) or a failure.",
  notes: [
    "alt is the accessible name and has no default. An image that is purely decorative passes alt=\"\" — an empty alt is a decision, and it is the one thing a host can say that removes the image from the accessibility tree.",
    "width and height always reserve the box. The browser derives the aspect ratio from the pair before the bytes arrive, which is what stops the page from jumping when the image loads.",
    "fit=cover crops and fit=contain letterboxes; the crop happens inside the reserved box, so the layout does not change with the fit. fill stretches, which is right for a gradient-like asset and wrong for a photo.",
    "srcset is passed through and adds sizes, so the browser picks the resolution. A srcset without sizes under-resolves on a wide viewport, which is why the pair travels together.",
    "loading is lazy by default; an above-the-fold hero passes loading={false}, because lazy on the first paint is a visible delay for no benefit.",
    "There is no fallback slot: a broken image shows the browser's own broken state, and the alt text is what a reader gets. A designed failure state is the caller's to render around it.",
  ],
  examples: [
    {
      id: "image-basic",
      title: "Reserved box",
      description:
        "width and height reserve the space before the bytes arrive. The dashed box below stands in for the asset.",
      render() {
        return (
          <Image
            src=""
            alt="Team offsite in Lisbon"
            width={480}
            height={270}
            fit="cover"
          />
        );
      },
    },
    {
      id: "image-contain",
      title: "Contain",
      description:
        "fit=contain keeps the whole picture inside the box, which is what a diagram or a logo needs. The reserved box and the layout are unchanged.",
      render() {
        return (
          <Image
            src=""
            alt="Architecture diagram"
            width={480}
            height={270}
            fit="contain"
            loading={false}
          />
        );
      },
    },
    {
      id: "image-decorative",
      title: "Decorative",
      description:
        "alt=\"\" is a decision, not an omission: it removes the image from the accessibility tree. The text beside it carries the meaning.",
      render() {
        return (
          <div className="row">
            <Image src="" alt="" width={64} height={64} fit="cover" />
            <span>A decorative texture beside a caption that says what it is.</span>
          </div>
        );
      },
    },
  ],
};
