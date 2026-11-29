// Pure layout projection for the strict board. Given the committed measurement
// facts and a prospective order, it packs each container along its measured axis
// and answers where rows will rest after the drop. It never invents geometry:
// a container with an unmeasured row is absent from the result, and callers fall
// back to neighbour-based slots instead of pretending the missing size is known.
//
// @experimental — the shape may change in any minor release.

import type { Rect } from "@ui-kit/dnd/geometry";
import { axisOf } from "@ui-kit/dnd/multi-container";

export interface BoardProjectionContainerInput {
  readonly id: string;
  readonly items: readonly string[];
}

export interface BoardProjectionMeasurement {
  readonly id: string;
  readonly rect: Rect;
  readonly content?: Rect;
  readonly items: readonly { readonly id: string; readonly rect: Rect }[];
}

export interface BoardProjection {
  /** Final rects for rows in completely measured containers. */
  readonly rects: ReadonlyMap<string, Rect>;
  /** Containers whose final rows were all measured. */
  readonly completeContainers: ReadonlySet<string>;
}

type Axis = "vertical" | "horizontal";

function axisFor(container: BoardProjectionMeasurement): Axis {
  return axisOf({
    id: container.id,
    rect: container.rect,
    items: container.items.map((item, index) => ({ id: item.id, index, rect: item.rect })),
  });
}

function startOf(rect: Rect, axis: Axis): number {
  return axis === "vertical" ? rect.y : rect.x;
}

function crossOf(rect: Rect, axis: Axis): number {
  return axis === "vertical" ? rect.x : rect.y;
}

function extentOf(rect: Rect, axis: Axis): number {
  return axis === "vertical" ? rect.height : rect.width;
}

function withAxis(rect: Rect, axis: Axis, start: number, cross: number): Rect {
  return axis === "vertical"
    ? { x: cross, y: start, width: rect.width, height: rect.height }
    : { x: start, y: cross, width: rect.width, height: rect.height };
}

function measuredGap(items: readonly { readonly rect: Rect }[], axis: Axis): number | undefined {
  for (let index = 1; index < items.length; index += 1) {
    const previous = items[index - 1]?.rect;
    const current = items[index]?.rect;
    if (previous === undefined || current === undefined) continue;
    const gap = startOf(current, axis) - (startOf(previous, axis) + extentOf(previous, axis));
    if (gap > 0) return gap;
  }
  return undefined;
}

/**
 * Projects the final resting layout for every container whose rows are fully
 * measured. Sizes travel with rows; along-axis positions are repacked in the
 * prospective order; cross-axis offsets are preserved relative to the content
 * box so variable-width rows keep the alignment their measured geometry showed.
 */
export function projectBoardLayout(
  committed: readonly BoardProjectionContainerInput[],
  prospective: readonly BoardProjectionContainerInput[],
  layout: readonly BoardProjectionMeasurement[],
): BoardProjection {
  const measuredContainers = new Map(layout.map((container) => [container.id, container]));
  const measuredItems = new Map<string, {
    readonly container: BoardProjectionMeasurement;
    readonly item: { readonly id: string; readonly rect: Rect };
  }>();
  for (const container of layout) {
    for (const item of container.items) measuredItems.set(item.id, { container, item });
  }

  let sharedGap: number | undefined;
  const axes = new Map<string, Axis>();
  for (const container of layout) {
    const axis = axisFor(container);
    axes.set(container.id, axis);
    sharedGap ??= measuredGap(container.items, axis);
  }

  const rects = new Map<string, Rect>();
  const completeContainers = new Set<string>();
  for (const target of prospective) {
    const measured = measuredContainers.get(target.id);
    if (measured === undefined) continue;
    const axis = axes.get(target.id) ?? "vertical";
    const content = measured.content ?? measured.rect;
    const committedContainer = committed.find((container) => container.id === target.id);
    const firstCommittedId = committedContainer?.items[0];
    const firstCommitted = firstCommittedId === undefined ? undefined : measuredItems.get(firstCommittedId);
    const initialOffset = firstCommitted === undefined
      ? 0
      : startOf(firstCommitted.item.rect, axis) - startOf(content, axis);
    const gap = measuredGap(measured.items, axis) ?? sharedGap ?? 0;

    const rows: { readonly id: string; readonly rect: Rect; readonly source: BoardProjectionMeasurement }[] = [];
    let complete = true;
    for (const id of target.items) {
      const found = measuredItems.get(id);
      if (found === undefined) {
        complete = false;
        break;
      }
      rows.push({ id, rect: found.item.rect, source: found.container });
    }
    if (!complete) continue;

    let cursor = startOf(content, axis) + initialOffset;
    for (const row of rows) {
      const sourceContent = row.source.content ?? row.source.rect;
      const cross = crossOf(content, axis) + crossOf(row.rect, axis) - crossOf(sourceContent, axis);
      rects.set(row.id, withAxis(row.rect, axis, cursor, cross));
      cursor += extentOf(row.rect, axis) + gap;
    }
    completeContainers.add(target.id);
  }
  return { rects, completeContainers };
}
