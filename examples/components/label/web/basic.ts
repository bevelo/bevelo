import "@bevelo/web/elements/label";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><bevelo-label for="email-field" label="Email" required></bevelo-label>' +
    '<input id="email-field" type="email" autocomplete="email" /></div>';
}
