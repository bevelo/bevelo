import { mount as mountSvelte } from "svelte";
import Column from "./Column.svelte";

export function mount(root: HTMLElement): void {
  mountSvelte(Column, { target: root });
}
