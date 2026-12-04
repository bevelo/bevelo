import { mountExample } from "../example";
import * as fixture from "../../fixtures/popover/svelte";

export function mount(root: HTMLElement): Promise<void> {
  return mountExample(root, "popover-basic", fixture);
}
