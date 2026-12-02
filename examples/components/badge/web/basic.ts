import "@bevelo/web/elements/badge";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="row">' +
    '<bevelo-badge label="Default"></bevelo-badge>' +
    '<bevelo-badge variant="secondary" label="Draft"></bevelo-badge>' +
    '<bevelo-badge variant="destructive" dot>Failed</bevelo-badge>' +
    '<bevelo-badge variant="outline" size="sm" label="v2"></bevelo-badge>' +
    "</div>";
}
