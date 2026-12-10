import { mount as mountSvelte } from "svelte";
import TriggerSession from "./TriggerSession.svelte";

export function mount(root: HTMLElement): void {
  mountSvelte(TriggerSession, { target: root });
}
