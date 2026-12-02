import "@bevelo/web/elements/separator";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><p>Above the line: the first block of content.</p>' +
    '<bevelo-separator label="Section break"></bevelo-separator>' +
    "<p>Below the line: the next block of content.</p></div>";
}
