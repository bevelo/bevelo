import "@bevelo/web/elements/spinner";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="row"><ui-spinner label="Loading results"></ui-spinner><ui-spinner size="lg" decorative></ui-spinner></div>';
}
