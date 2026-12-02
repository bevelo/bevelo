import "@bevelo/web/elements/spinner";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="row"><bevelo-spinner label="Loading results"></bevelo-spinner><bevelo-spinner size="lg" decorative></bevelo-spinner></div>';
}
