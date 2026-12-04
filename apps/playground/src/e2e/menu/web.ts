import { mountExample } from "../example";
import * as example from "../../../../../examples/components/menu/web/basic";

export function mount(root: HTMLElement): Promise<void> {
  return mountExample(root, "menu-basic", example);
}
