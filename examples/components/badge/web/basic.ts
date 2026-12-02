import "@bevelo/web/elements/badge";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="row">' +
    '<ui-badge label="Default"></ui-badge>' +
    '<ui-badge variant="secondary" label="Draft"></ui-badge>' +
    '<ui-badge variant="destructive" dot>Failed</ui-badge>' +
    '<ui-badge variant="outline" size="sm" label="v2"></ui-badge>' +
    "</div>";
}
