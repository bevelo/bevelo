import "@ui-kit/web/elements/progress";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<ui-progress value="42" label="Uploading report" show-value></ui-progress>';
}
