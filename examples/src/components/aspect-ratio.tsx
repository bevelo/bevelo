import { AspectRatio } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "aspect-ratio",
  title: "Aspect ratio",
  description:
    "Reserves a box at a fixed width-to-height ratio, so content that loads later does not reflow the page. The reserved space is real layout, not a padding hack, so a child that fills the box stays put while the rest of the page is being read.",
  notes: [
    "ratio is width ÷ height: 16/9 for a video, 1 for a square avatar, 4/3 for a photo. It is a number, so a host writes 16 / 9 rather than parsing a string.",
    "The box is sized by its parent's width and derives its height, which is what makes it work inside a grid track without a measured width. A box that must also be height-constrained needs the parent to set a height.",
    "A non-finite or non-positive ratio is treated as 1:1, because a ratio of zero is a box with no area, which is indistinguishable from a bug.",
    "children fill the box; the ratio element does not clip, so a child that overflows is visible. A host that needs a crop gives the child overflow:hidden and object-fit.",
    "It carries no role and no name: it is a layout box, and the thing inside it is what a reader needs.",
  ],
  examples: [
    {
      id: "aspect-ratio-video",
      title: "16:9",
      description:
        "The ratio a video or an embed needs. The grey box below stands in for the player; the page does not move when it loads.",
      render() {
        return (
          <AspectRatio ratio={16 / 9}>
            <div
              style={{
                width: "100%",
                height: "100%",
                display: "grid",
                placeItems: "center",
                background: "var(--muted, #1b1b1e)",
                borderRadius: "8px",
              }}
            >
              16 : 9
            </div>
          </AspectRatio>
        );
      },
    },
    {
      id: "aspect-ratio-square",
      title: "1:1",
      description:
        "A square that stays square as the column narrows, which is the case a fixed height gets wrong.",
      render() {
        return (
          <div style={{ maxWidth: "12rem" }}>
            <AspectRatio ratio={1}>
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "grid",
                  placeItems: "center",
                  background: "var(--muted, #1b1b1e)",
                  borderRadius: "50%",
                }}
              >
                1:1
              </div>
            </AspectRatio>
          </div>
        );
      },
    },
    {
      id: "aspect-ratio-invalid",
      title: "A broken ratio",
      description:
        "A ratio of zero would reserve no space at all, so it falls back to 1:1. The box stays visible, which is how a bad value is noticed instead of silently collapsing the layout.",
      render() {
        return (
          <div style={{ maxWidth: "10rem" }}>
            <AspectRatio ratio={0}>
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "grid",
                  placeItems: "center",
                  border: "1px dashed var(--border, #2a2a2f)",
                  borderRadius: "8px",
                }}
              >
                0 → 1:1
              </div>
            </AspectRatio>
          </div>
        );
      },
    },
  ],
};
