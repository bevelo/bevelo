import "@bevelo/web/elements/field";
import "@bevelo/web/elements/slider";

export function mount(root: HTMLElement) {
  root.innerHTML = '<bevelo-field label="Volume"><bevelo-slider default-value="75"></bevelo-slider></bevelo-field>';
}
