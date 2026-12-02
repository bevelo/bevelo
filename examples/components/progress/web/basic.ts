import "@bevelo/web/elements/progress";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-progress value="42" label="Uploading report" show-value></bevelo-progress>';
}
