import "@bevelo/web/elements/waterfall";

export function mount(root: HTMLElement) {
  const heights = [120, 80, 160, 100, 140, 90];
  const waterfall = document.createElement("bevelo-waterfall");
  waterfall.label = "Gallery";
  waterfall.columns = 3;
  waterfall.gap = 8;
  waterfall.items = heights.map((height, index) => ({ id: "tile-" + index, height }));
  waterfall.innerHTML = heights
    .map((height, index) => '<div class="muted" style="height: ' + height + 'px; border: 1px dashed currentColor">Tile ' + (index + 1) + "</div>")
    .join("");
  root.append(waterfall);
}
