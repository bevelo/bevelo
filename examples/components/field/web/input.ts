import "@bevelo/web/elements/field";

// The element wires the slotted input to its caption and hint: its id, its
// aria-describedby and the field's state.
export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div data-slot="stack">' +
    '<bevelo-field label="Username" hint="Choose a unique username for your account.">' +
    '<input name="username" placeholder="hollis" autocomplete="username">' +
    "</bevelo-field>" +
    "</div>";
}
