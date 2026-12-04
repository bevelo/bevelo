import { mount as mountSvelte } from "svelte";
import Presence from "./Presence.svelte";

export function mount(root: HTMLElement): void {
  mountSvelte(Presence, { target: root });
}
