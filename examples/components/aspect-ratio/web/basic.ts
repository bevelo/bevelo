import "@bevelo/web/elements/aspect-ratio";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div style="max-width: 320px"><bevelo-aspect-ratio ratio="1.7777">' +
    '<div class="muted" style="display: grid; place-items: center; height: 100%; border: 1px dashed currentColor">16 : 9</div>' +
    "</bevelo-aspect-ratio></div>";
}
