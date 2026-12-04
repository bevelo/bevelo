import { mountExample } from "../example";
import * as fixture from "../../fixtures/menu/svelte";

export function mount(root: HTMLElement): Promise<void> {
  return mountExample(root, "menu-basic", fixture);
}
