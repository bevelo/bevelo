import { Skeleton } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "skeleton",
  title: "Skeleton",
  description:
    "A placeholder that holds the shape of content while it loads. Purely decorative: a skeleton is removed from the accessibility tree entirely, because the fact that something is loading is the loading region's job to announce, not each grey bar's.",
  notes: [
    "aria-hidden, always. A skeleton that announced itself would read out a dozen meaningless boxes; the container that owns the load is what says 'loading'.",
    "shape=text draws a text-line-height bar, rectangular a box, circular an avatar. lines>1 stacks that many text bars with the last one short, which is the shape a paragraph reads as.",
    "width and height are CSS lengths as strings ('60%', '12rem'). They exist so a placeholder can match measured content instead of guessing.",
    "animated respects prefers-reduced-motion: the shimmer is a pulse, and the pulse stops when motion is reduced. A static grey bar still conveys 'not loaded'.",
    "size is deliberately absent: a skeleton takes its size from the content it stands in for. A skeleton that has to be told its size is usually a skeleton in the wrong place.",
  ],
  examples: [
    {
      id: "skeleton-text",
      title: "A paragraph",
      description:
        "Three text lines with the last one short, which is what a finished paragraph looks like. One grey rectangle per line would read as three separate facts.",
      render() {
        return (
          <div className="stack">
            <Skeleton lines={3} width="80%" />
          </div>
        );
      },
    },
    {
      id: "skeleton-card",
      title: "A card while it loads",
      description:
        "A circular avatar beside two text lines, which is the shape of the card that replaces it. The container is the thing that announces loading.",
      render() {
        return (
          <div className="row" aria-busy="true" aria-label="Loading profile">
            <Skeleton shape="circular" width="40px" height="40px" />
            <div className="stack">
              <Skeleton width="12rem" />
              <Skeleton width="8rem" />
            </div>
          </div>
        );
      },
    },
    {
      id: "skeleton-static",
      title: "Without the shimmer",
      description:
        "animated={false} for a surface that is about to be replaced within a frame, where a pulse would be a flicker rather than a signal.",
      render() {
        return (
          <div className="stack">
            <Skeleton animated={false} shape="rectangular" height="6rem" />
          </div>
        );
      },
    },
  ],
};
