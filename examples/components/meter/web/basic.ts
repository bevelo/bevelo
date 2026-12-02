import "@bevelo/web/elements/meter";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><bevelo-meter value="62" label="Disk used" value-text="62 percent"></bevelo-meter>' +
    '<p class="muted">62 of 100</p></div>';
}
