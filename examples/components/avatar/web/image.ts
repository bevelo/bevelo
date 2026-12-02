import "@bevelo/web/elements/avatar";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="row"><bevelo-avatar src="https://github.com/shadcn.png" name="Ada Lovelace" alt="" size="md"></bevelo-avatar></div>';
}
