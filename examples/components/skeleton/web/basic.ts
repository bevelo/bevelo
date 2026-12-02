import "@bevelo/web/elements/skeleton";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="row">' +
    '<bevelo-skeleton shape="circle" width="40px" height="40px"></bevelo-skeleton>' +
    '<div class="stack" style="flex: 1"><bevelo-skeleton shape="text" lines="3"></bevelo-skeleton></div>' +
    "</div>";
}
