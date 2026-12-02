// Tests for the dnd-kit migration codemod.
//
// The codemod is the part of the migration a host runs once and then trusts, so its contract is
// checked the way a host would notice it: run it over a fixture directory and read both the report
// and the files it produced. Every case here is one of the failures the first migration proof found
// across real-world rewritten files.
//
// Run: node --test scripts/codemod-dnd-kit.test.mjs

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "codemod-dnd-kit.mjs");

/** A scratch checkout holding the files a case needs. */
function checkout(files) {
  const dir = mkdtempSync(join(tmpdir(), "codemod-dnd-kit-"));
  for (const [name, contents] of Object.entries(files)) writeFileSync(join(dir, name), contents);
  return dir;
}

function run(dir, extra = []) {
  return execFileSync(process.execPath, [SCRIPT, dir, ...extra], { encoding: "utf8" });
}

function read(dir, name) {
  return readFileSync(join(dir, name), "utf8");
}

test("CSS.Transform.toString becomes transformCss and the import arrives with it", () => {
  const dir = checkout({
    "row.tsx": [
      'import { CSS } from "@dnd-kit/utilities";',
      'import { useSortable } from "@dnd-kit/sortable";',
      "",
      "export function Row({ id }: { id: string }) {",
      "  const state = useSortable({ id });",
      "  return <div style={{ transform: CSS.Transform.toString(state.transform) }} />;",
      "}",
      "",
    ].join("\n"),
  });
  try {
    const output = run(dir, ["--verify"]);
    const rewritten = read(dir, "row.tsx");
    // The unresolved identifier the old codemod shipped: transformCss with no import.
    assert.match(rewritten, /import \{ transformCss \} from "@bevelo\/dnd";/);
    assert.match(rewritten, /transform: transformCss\(state\.transform\)/);
    assert.doesNotMatch(rewritten, /CSS\.Transform/);
    assert.doesNotMatch(rewritten, /@dnd-kit\/utilities/);
    assert.match(output, /verify: clean/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a strategy that is still referenced keeps its import, routed to compat", () => {
  const dir = checkout({
    "board.tsx": [
      'import { SortableContext, rectSortingStrategy } from "@dnd-kit/sortable";',
      "",
      "export function useStrategy(strategy = rectSortingStrategy) {",
      "  return strategy;",
      "}",
      "",
      "export function Board({ ids }: { ids: string[] }) {",
      "  return <SortableContext items={ids}>{null}</SortableContext>;",
      "}",
      "",
    ].join("\n"),
  });
  try {
    run(dir);
    const rewritten = read(dir, "board.tsx");
    assert.match(rewritten, /rectSortingStrategy/);
    assert.match(rewritten, /from "@bevelo\/react-compat\/dnd-kit";/);
    assert.doesNotMatch(rewritten, /@dnd-kit\/sortable/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a strategy used only as a strategy prop is dropped, and the report says so", () => {
  const dir = checkout({
    "list.tsx": [
      'import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";',
      "",
      "export function List({ ids }: { ids: string[] }) {",
      "  return <SortableContext items={ids} strategy={verticalListSortingStrategy}>{null}</SortableContext>;",
      "}",
      "",
    ].join("\n"),
  });
  try {
    const output = run(dir);
    const rewritten = read(dir, "list.tsx");
    assert.doesNotMatch(rewritten, /verticalListSortingStrategy/);
    assert.match(output, /dropped 1 unused import/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an import type statement is rewritten too", () => {
  const dir = checkout({
    "drag.tsx": [
      'import type { DragEndEvent, Over } from "@dnd-kit/core";',
      'import { useDraggable } from "@dnd-kit/core";',
      "",
      "export function useRow(id: string): Over | null {",
      "  const state = useDraggable({ id });",
      "  return state.isDragging ? { id, data: {} } : null;",
      "}",
      "",
      "export function onEnd(event: DragEndEvent): void {",
      "  void event.active.id;",
      "}",
      "",
    ].join("\n"),
  });
  try {
    run(dir);
    const rewritten = read(dir, "drag.tsx");
    assert.match(rewritten, /import type \{ DragEndEvent, Over \} from "@bevelo\/react-compat\/dnd-kit";/);
    assert.doesNotMatch(rewritten, /@dnd-kit\/core/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an unknown core name is reported and left on dnd-kit, not silently routed", () => {
  const dir = checkout({
    "collision.ts": [
      'import { closestCenter, type CollisionDetection } from "@dnd-kit/core";',
      "",
      "export const detect: CollisionDetection = (args) => args.droppableContainers;",
      "",
      "void closestCenter;",
      "",
    ].join("\n"),
  });
  try {
    const output = run(dir);
    const rewritten = read(dir, "collision.ts");
    // The known name moved; the unknown one stayed and was reported for a human.
    assert.match(rewritten, /import \{ closestCenter \} from "@bevelo\/react-compat\/dnd-kit";/);
    assert.match(rewritten, /import type \{ CollisionDetection \} from "@dnd-kit\/core";/);
    assert.match(output, /unknown symbols \(1\)/);
    assert.match(output, /CollisionDetection/);
    assert.match(output, /left on @dnd-kit\/core/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an event's active.data.current becomes the bag the bridge publishes", () => {
  const dir = checkout({
    "board.tsx": [
      'import { type DragStartEvent, DndContext } from "@dnd-kit/core";',
      "",
      "export function Board() {",
      "  const onDragStart = (event: DragStartEvent) => {",
      '    if (event.active.data.current?.type !== "card") return;',
      "    const id = event.active.data.current?.id;",
      "    void id;",
      "  };",
      "  return <DndContext onDragStart={onDragStart}>{null}</DndContext>;",
      "}",
      "",
    ].join("\n"),
  });
  try {
    const output = run(dir, ["--verify"]);
    const rewritten = read(dir, "board.tsx");
    // dnd-kit wrapped the registered value as {current}; the bridge publishes the bag itself.
    assert.match(rewritten, /event\.active\.data\?\.type !== "card"/);
    assert.match(rewritten, /event\.active\.data\?\.id/);
    assert.doesNotMatch(rewritten, /\.data\.current/);
    assert.match(output, /\[imports, data\.current\]/);
    assert.match(output, /verify: clean/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an event's over.data.current is unwrapped too, including a parameter typed as its end", () => {
  const dir = checkout({
    "drop.tsx": [
      'import { type DragEndEvent, DndContext } from "@dnd-kit/core";',
      "",
      'export function blockIdFrom(over: DragEndEvent["over"]): string | null {',
      "  const type = over?.data.current?.type;",
      '  return type === "block" ? String(over?.id) : null;',
      "}",
      "",
      "export function onDragEnd(event: DragEndEvent) {",
      "  const blockId = blockIdFrom(event.over);",
      "  void blockId;",
      "}",
      "",
      "<DndContext />;",
      "",
    ].join("\n"),
  });
  try {
    run(dir, ["--verify"]);
    const rewritten = read(dir, "drop.tsx");
    assert.match(rewritten, /over\?\.data\?\.type/);
    assert.doesNotMatch(rewritten, /\.data\.current/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a measuring prop is deleted on DndContext, and its now-unused import with it", () => {
  const dir = checkout({
    "groups.tsx": [
      'import { closestCenter, DndContext, MeasuringStrategy } from "@dnd-kit/core";',
      "",
      "export function Groups({ items }: { items: string[] }) {",
      "  return (",
      "    <DndContext",
      "      collisionDetection={closestCenter}",
      "      measuring={{",
      "        droppable: { strategy: MeasuringStrategy.Always },",
      "      }}",
      "    >",
      "      <div>{items.length}</div>",
      "    </DndContext>",
      "  );",
      "}",
      "",
    ].join("\n"),
  });
  try {
    const output = run(dir, ["--verify"]);
    const rewritten = read(dir, "groups.tsx");
    // Accepted and ignored by the bridge, so the prop is as dead as a strategy prop.
    assert.doesNotMatch(rewritten, /measuring/);
    assert.doesNotMatch(rewritten, /MeasuringStrategy/);
    // The rest of the tag survives; only the dead attribute went.
    assert.match(rewritten, /collisionDetection=\{closestCenter\}/);
    assert.match(output, /dropped 1 unused import/);
    assert.match(output, /verify: clean/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a measuring prop whose MeasuringStrategy import is still used keeps the import and is reported", () => {
  const dir = checkout({
    "kanban.tsx": [
      'import { DndContext, MeasuringStrategy } from "@dnd-kit/core";',
      "",
      "const OWNED_MEASURING = {",
      "  droppable: { strategy: MeasuringStrategy.Always },",
      "} as const;",
      "",
      "export function Kanban() {",
      "  return <DndContext measuring={OWNED_MEASURING}>{null}</DndContext>;",
      "}",
      "",
    ].join("\n"),
  });
  try {
    const output = run(dir, ["--verify"]);
    const rewritten = read(dir, "kanban.tsx");
    assert.doesNotMatch(rewritten, /measuring=\{|measuring=\{OWNED_MEASURING\}/);
    // Never delete an import still referenced: the bag above still names it.
    assert.match(rewritten, /import \{ MeasuringStrategy \} from "@dnd-kit\/core";/);
    assert.match(output, /still referenced after the measuring prop left/);
    assert.match(output, /verify: clean/);
    // And the bag the prop was the only reader of is named, because nothing type-checks it away.
    assert.match(output, /measuring bag \(1\): kanban\.tsx constant OWNED_MEASURING/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a data.current that is not an event is reported, not rewritten", () => {
  const dir = checkout({
    "collision.ts": [
      'import { closestCenter } from "@dnd-kit/core";',
      "",
      "interface Args {",
      "  active: { data: { current?: { type: string } } };",
      "  droppableContainers: { data: { current?: { type: string } } }[];",
      "}",
      "",
      "export function detect(args: Args) {",
      '  if (args.active.data.current?.type !== "block") return closestCenter;',
      "  return args.droppableContainers[0]?.data.current?.type;",
      "}",
      "",
    ].join("\n"),
  });
  try {
    const output = run(dir, ["--verify"]);
    const rewritten = read(dir, "collision.ts");
    // dnd-kit's Active/DroppableContainer keep the {current} wrapper: guessing would read undefined.
    assert.match(rewritten, /args\.active\.data\.current\?\.type/);
    assert.match(rewritten, /droppableContainers\[0\]\?\.data\.current\?\.type/);
    assert.match(output, /left for the host \(2\)/);
    assert.match(output, /data\.current \(2\): collision\.ts line 9 \(active\), collision\.ts line 10 \(expression\)/);
    assert.match(output, /verify: clean/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the event payloads the bridge does not publish are reported, and left as they are", () => {
  const dir = checkout({
    "end.tsx": [
      'import { type DragEndEvent, type DragOverEvent, DndContext } from "@dnd-kit/core";',
      "",
      "export function onDragEnd(event: DragEndEvent) {",
      "  const start = event.activatorEvent;",
      "  void start;",
      "  void event.collisions;",
      "  void event.over?.rect;",
      "}",
      "",
      "export function onDragOver(event: DragOverEvent) {",
      "  void event.active.rect;",
      "}",
      "",
      "<DndContext />;",
      "",
    ].join("\n"),
  });
  try {
    const output = run(dir, ["--verify"]);
    const rewritten = read(dir, "end.tsx");
    assert.match(rewritten, /event\.activatorEvent/);
    assert.match(rewritten, /event\.collisions/);
    assert.match(rewritten, /event\.over\?\.rect/);
    assert.match(rewritten, /event\.active\.rect/);
    assert.match(output, /activatorEvent \(1\)/);
    assert.match(output, /collisions \(1\)/);
    assert.match(output, /event\.rect \(2\)/);
    assert.match(output, /verify: clean/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
