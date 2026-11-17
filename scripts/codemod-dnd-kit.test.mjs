// Tests for the dnd-kit migration codemod.
//
// The codemod is the part of the migration a host runs once and then trusts, so its contract is
// checked the way a host would notice it: run it over a fixture directory and read both the report
// and the files it produced. Every case here is one of the failures the first migration proof found
// across verdeln's 40 rewritten files.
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
    assert.match(rewritten, /import \{ transformCss \} from "@ui-kit\/dnd";/);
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
    assert.match(rewritten, /from "@ui-kit\/react\/compat";/);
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
    assert.match(rewritten, /import type \{ DragEndEvent, Over \} from "@ui-kit\/react\/compat";/);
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
    assert.match(rewritten, /import \{ closestCenter \} from "@ui-kit\/react\/compat";/);
    assert.match(rewritten, /import type \{ CollisionDetection \} from "@dnd-kit\/core";/);
    assert.match(output, /unknown symbols \(1\)/);
    assert.match(output, /CollisionDetection/);
    assert.match(output, /left on @dnd-kit\/core/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
