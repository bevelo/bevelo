import "@bevelo/web/elements/separator";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><p>Above the line: the first block of content.</p>' +
    '<ui-separator label="Section break"></ui-separator>' +
    "<p>Below the line: the next block of content.</p></div>";
}
