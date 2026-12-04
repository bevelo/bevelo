import { mount as mountSvelte } from "svelte";
import Board from "./Board.svelte";

export function mount(root: HTMLElement): void {
  mountSvelte(Board, { target: root });
}
