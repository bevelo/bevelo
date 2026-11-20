import { render } from "solid-js/web";
import { createComponent, type Component } from "solid-js";

export function mount(module: { Example: Component }, host: HTMLElement) {
  const dispose = render(() => createComponent(module.Example, {}), host);
  return () => {
    dispose();
  };
}
