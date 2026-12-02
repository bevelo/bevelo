import "@bevelo/web/elements/label";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><ui-label for="email-field" label="Email" required></ui-label>' +
    '<input id="email-field" type="email" autocomplete="email" /></div>';
}
