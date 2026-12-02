import "@bevelo/web/elements/card";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-card title="Team plan" description="Billed yearly, five seats included.">' +
    '<button slot="action" type="button">Manage</button>' +
    "<p>Next invoice on 1 March for 240 EUR.</p>" +
    '<p slot="footer" class="muted">Seats can be added at any time.</p>' +
    "</bevelo-card>";
}
