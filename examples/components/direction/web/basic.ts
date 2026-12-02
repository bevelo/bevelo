import "@bevelo/web/elements/direction";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-direction direction="rtl"><p>مرحبا بالعالم: this paragraph reads right to left.</p></bevelo-direction>';
}
