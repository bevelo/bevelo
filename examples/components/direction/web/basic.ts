import "@bevelo/web/elements/direction";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<ui-direction direction="rtl"><p>مرحبا بالعالم: this paragraph reads right to left.</p></ui-direction>';
}
