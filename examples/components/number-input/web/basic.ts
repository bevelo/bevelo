import "@bevelo/web/elements/field";
import "@bevelo/web/elements/number-input";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-field label="Quantity"><bevelo-number-input default-value="1" min="1"></bevelo-number-input></bevelo-field>';
}
