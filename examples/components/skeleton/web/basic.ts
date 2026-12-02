import "@bevelo/web/elements/skeleton";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="row">' +
    '<ui-skeleton shape="circle" width="40px" height="40px"></ui-skeleton>' +
    '<div class="stack" style="flex: 1"><ui-skeleton shape="text" lines="3"></ui-skeleton></div>' +
    "</div>";
}
