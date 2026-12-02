import "@bevelo/web/elements/field";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-field label="Email" hint="We use it for sign-in only." required>' +
    '<input type="email" name="email" autocomplete="email" required>' +
    "</bevelo-field>";
  const field = root.querySelector("bevelo-field") as HTMLElement;
  const input = field.querySelector("input") as HTMLInputElement;
  const label = field.querySelector("label");
  if (label !== null) {
    input.id = label.htmlFor;
  }
  const hint = field.querySelector("[data-hint]");
  if (hint !== null && hint.id !== "") {
    input.setAttribute("aria-describedby", hint.id);
  }
}
