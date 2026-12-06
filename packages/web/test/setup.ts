// jsdom implements Range without layout, so it has no getClientRects. The
// positioning engine asks a `display: contents` anchor's range for its boxes on
// a later frame; an empty list is what a layout-free document would answer.
if (typeof Range !== "undefined" && typeof Range.prototype.getClientRects !== "function") {
  Range.prototype.getClientRects = function getClientRects(): DOMRectList {
    const list: DOMRect[] = [];
    return Object.assign(list, { item: (index: number) => list[index] ?? null }) as unknown as DOMRectList;
  };
}
