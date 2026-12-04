import { mount as mountSvelte } from "svelte";
import Tree from "./Tree.svelte";

export function mount(root: HTMLElement): void {
  mountSvelte(Tree, { target: root });
}
