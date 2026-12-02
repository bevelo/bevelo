// Agent tool specs over a CanvasSession so models can read canvas outlines
// and drive canvas operations alongside the DOM agent bridge.
//
// @experimental — first cut of canvas agent tools; may change in any minor release.

import type { AlignMode } from "./align";
import type { ArrangeMode } from "./arrange";
import type { CanvasSession } from "./session";
import type { CanvasElement } from "./types";

/**
 * One agent tool: core's `AgentToolSpec`, declared structurally so a host passes
 * these straight to `createAgent().registerTools` without this package importing core.
 */
export interface CanvasAgentTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly annotations?: Record<string, boolean>;
  readonly execute?: (
    input: Record<string, unknown>,
    context?: { readonly signal?: AbortSignal },
  ) => unknown;
}

/** Creates WebMCP-compatible agent tool descriptors bound to a canvas session. */
export function canvasAgentTools<T extends CanvasElement>(
  session: CanvasSession<T>,
): readonly CanvasAgentTool[] {
  return [
    {
      name: "canvas_outline",
      description:
        "Returns the canvas element tree in reading order and the currently selected element ids.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: () => ({
        selection: session.selection.ids(),
        outline: session.outline(),
      }),
    },
    {
      name: "canvas_act",
      description:
        "Runs a canvas session command: align, distribute, arrange, duplicate, group, ungroup, useTool, or deleteSelection.",
      inputSchema: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [
              "align",
              "distribute",
              "arrange",
              "duplicate",
              "group",
              "ungroup",
              "useTool",
              "deleteSelection",
            ],
          },
          mode: { type: "string" },
          axis: { type: "string", enum: ["x", "y"] },
          tool: { type: "string" },
        },
        required: ["action"],
      },
      annotations: { consequentialHint: true, untrustedContentHint: true },
      execute: (input) => {
        const kind = String(input.action ?? "");
        switch (kind) {
          case "align":
            return { ok: session.align(input.mode as AlignMode) };
          case "distribute":
            return { ok: session.distribute(input.axis as "x" | "y") };
          case "arrange":
            return { ok: session.arrange(input.mode as ArrangeMode) };
          case "duplicate":
            return { ok: true, ids: session.duplicate() };
          case "group":
            return { ok: session.group() };
          case "ungroup":
            return { ok: session.ungroup() };
          case "useTool":
            session.tools.use(String(input.tool ?? ""));
            return { ok: true, tool: session.tools.current() };
          case "deleteSelection":
            return {
              ok: session.keyDown({
                key: "Delete",
                shiftKey: false,
                altKey: false,
                ctrlKey: false,
                metaKey: false,
              }),
            };
          default:
            return { ok: false, reason: "unknown-action" };
        }
      },
    },
  ];
}
