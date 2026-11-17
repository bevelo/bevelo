// Compile-time checks on the tool contract. Nothing here runs: `tsc -p tsconfig.json` (the
// package's typecheck) is the test, and an expectation that stops holding fails the build.
//
// The rule under test: a tool that paints an overlay must also say where it paints, and a tool
// with no overlay has neither member. Each @ts-expect-error below is a case the type must reject;
// if the type ever accepts one, the directive becomes an error of its own and the build fails.

import type { CanvasTool } from "../src/tool";
import type { CanvasElement } from "../src/types";

interface Element extends CanvasElement {
  readonly kind?: string;
}

// A tool with no overlay: both overlay members are absent, and that is accepted.
export const plain: CanvasTool<Element> = { id: "plain", label: "Plain", cursor: "default" };

// A tool with a full overlay pair: accepted.
export const paired: CanvasTool<Element> = {
  id: "paired",
  label: "Paired",
  cursor: "default",
  drawOverlay: () => undefined,
  overlayBounds: () => undefined,
};

// drawOverlay without overlayBounds: rejected, because the engine would not know what to repaint.
// @ts-expect-error — a tool that draws an overlay must declare its overlay area.
export const drawWithoutBounds: CanvasTool<Element> = { id: "bad", label: "Bad", cursor: "default", drawOverlay: () => undefined };

// overlayBounds without drawOverlay: rejected, because an area with nothing painted in it is a lie.
// @ts-expect-error — an overlay area without an overlay to paint is not a tool member.
export const boundsWithoutDraw: CanvasTool<Element> = { id: "bad2", label: "Bad2", cursor: "default", overlayBounds: () => undefined };
