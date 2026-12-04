import { mount as mountSvelte } from "svelte";
import Chat from "./Chat.svelte";

export function mount(root: HTMLElement): void {
  mountSvelte(Chat, { target: root });
}
