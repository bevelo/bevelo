import { mount as mountSvelte } from "svelte";
import List from "./List.svelte";

export function mount(root: HTMLElement): void {
  mountSvelte(List, { target: root });
}
