// The default tool set: ten tools, each with one shortcut key.
//
// A session registers these when the host does not name its own. The keys are the ones a
// drawing tool conventionally uses (v select, p pen, r rectangle, o ellipse, l line, h pan, e
// eraser, t text, s sticky, c connector), so a host that adds a tool picks a key that is not
// already here.
//
// @experimental — the set and its keys may change with the tools themselves.

import type { CanvasElement } from "../types";
import type { ToolFactory } from "../tool";
import { selectTool } from "./select";
import { penTool } from "./pen";
import { rectTool, ellipseTool, lineTool } from "./shape";
import { panTool } from "./pan";
import { eraserTool } from "./eraser";
import { textTool } from "./text";
import { stickyTool } from "./sticky";
import { connectorTool } from "./connector";

/** One default registration: a tool factory and the keys that select it. */
export interface DefaultToolRegistration<T extends CanvasElement> {
  readonly factory: ToolFactory<T>;
  readonly keys: readonly string[];
}

/**
 * The ten default tools, as fresh registrations.
 *
 * A function rather than a constant so every session gets its own list. The factories already
 * make a fresh tool per call; the list is the part that could otherwise be shared.
 */
export function canvasTools<T extends CanvasElement>(): readonly DefaultToolRegistration<T>[] {
  return [
    { factory: () => selectTool<T>(), keys: ["v"] },
    { factory: () => penTool<T>(), keys: ["p"] },
    { factory: () => rectTool<T>(), keys: ["r"] },
    { factory: () => ellipseTool<T>(), keys: ["o"] },
    { factory: () => lineTool<T>(), keys: ["l"] },
    { factory: () => panTool<T>(), keys: ["h"] },
    { factory: () => eraserTool<T>(), keys: ["e"] },
    { factory: () => textTool<T>(), keys: ["t"] },
    { factory: () => stickyTool<T>(), keys: ["s"] },
    { factory: () => connectorTool<T>(), keys: ["c"] },
  ];
}
