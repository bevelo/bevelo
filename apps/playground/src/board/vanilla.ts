import "./board.css";
import { sortableBoardStrictPrimitive } from "@ui-kit/core/primitives/sortable-board-strict";
import { bindSortableBoard } from "@ui-kit/core/bindings/sortable-board";
import type { AttrValue } from "@ui-kit/core";
import { createDragMotion } from "@ui-kit/motion";
import { demoFlags } from "./flags";

type Board = readonly { readonly id: string; readonly items: readonly string[] }[];

const INITIAL: Board = [
  { id: "todo", items: Array.from({ length: 8 }, (_, index) => "v-task-" + String(index + 1)) },
  { id: "doing", items: [] },
  { id: "done", items: ["v-ship", "v-review"] },
];

/** Writes a part's attributes onto an element, removing the ones the part no longer names. */
function applyAttrs(element: HTMLElement, attrs: Record<string, AttrValue>, written: Set<string>): void {
  for (const name of written) {
    if (!(name in attrs) || attrs[name] === undefined || attrs[name] === false) element.removeAttribute(name);
  }
  written.clear();
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    element.setAttribute(name, value === true ? "" : String(value));
    written.add(name);
  }
}

export function mountVanillaBoard(host: HTMLElement): void {
  const flags = demoFlags();
  const motion = flags.motion === undefined ? undefined : createDragMotion({ feel: flags.motion });
  const log = document.createElement("pre");
  log.className = "board-log";
  log.setAttribute("data-log", "vanilla");
  const instance = sortableBoardStrictPrimitive({
    defaultContainers: INITIAL,
    label: "Vanilla board",
    ...(motion === undefined
      ? { settleDurationMs: 180 }
      : { settleDurationMs: motion.settleDurationMs, gapDurationMs: motion.gapDurationMs, gapEasing: "var(--sortable-gap-easing)" }),
    onBoardChange: (next) => {
      log.textContent = JSON.stringify(next);
    },
  });

  const root = document.createElement("div");
  root.className = "board";
  root.setAttribute("data-board", "vanilla");
  const parts: { element: HTMLElement; name: string; address?: { scope?: string; index?: number }; written: Set<string> }[] = [];
  const track = (element: HTMLElement, name: string, address?: { scope?: string; index?: number }): HTMLElement => {
    parts.push({ element, name, ...(address === undefined ? {} : { address }), written: new Set() });
    return element;
  };

  /** Rebuilds the rows from the committed board; a drop is the only thing that changes it. */
  let renderedFor: Board | undefined;
  const build = (): void => {
    const board = instance.api.value();
    if (renderedFor !== undefined && JSON.stringify(renderedFor) === JSON.stringify(board)) return;
    renderedFor = board;
    parts.length = 0;
    root.replaceChildren();
    track(root, "root");
    for (const column of board) {
      const container = track(document.createElement("div"), "container", { scope: column.id });
      container.className = "board-column";
      container.setAttribute("aria-label", column.id);
      if (column.items.length === 0) {
        const empty = track(document.createElement("div"), "empty", { scope: column.id });
        empty.className = "board-empty";
        empty.textContent = "Drop here";
        container.append(empty);
      }
      column.items.forEach((id, index) => {
        const row = track(document.createElement("div"), "item", { scope: column.id, index });
        row.className = "board-card";
        row.textContent = id;
        container.append(row);
      });
      root.append(container);
    }
    const instructions = track(document.createElement("div"), "instructions");
    instructions.textContent = instance.part("instructions")?.state["text"] as string;
    root.append(instructions, track(document.createElement("div"), "announcer"));
  };

  const paint = (): void => {
    build();
    for (const part of parts) {
      const described = instance.part(part.name, part.address);
      if (described !== undefined) applyAttrs(part.element, described.attrs, part.written);
    }
  };

  host.append(root, log);
  paint();
  instance.subscribe(paint);
  bindSortableBoard(root, instance, () => ({ autoScroll: true, ...(motion === undefined ? {} : { motion }) }));
}
