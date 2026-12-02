import "@bevelo/web/elements/item";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack">' +
    '<ui-item title="Quarterly report" description="Shared by Ada" meta="2 MB">' +
    '<span slot="leading" aria-hidden="true">PDF</span>' +
    '<button slot="trailing" type="button">Open</button>' +
    "</ui-item>" +
    '<ui-item title="Budget" description="Edited yesterday" selected></ui-item>' +
    "</div>";
}
