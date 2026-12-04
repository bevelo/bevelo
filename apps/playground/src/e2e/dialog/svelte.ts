import { mountExample } from "../example";
import * as fixture from "../../fixtures/dialog/svelte";

export function mount(root: HTMLElement): Promise<void> {
  return mountExample(root, "dialog-basic", fixture);
}
